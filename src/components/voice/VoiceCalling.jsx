import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Phone,
  PhoneIncoming,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  X,
} from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { useSocket } from "../../hooks/socketProvider/SocketContext";
import UseAllUsers from "../../hooks/all-users/AllUsers";

const STUN_FALLBACK = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

const getId = (user) => String(user?.id ?? user?.userId ?? user?._id ?? "");

const formatDuration = (seconds) => {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
};

export default function VoiceCalling() {
  const socket = useSocket();
  const { user, accessToken } = useAuth();
  const { allUsers = [] } = UseAllUsers();

  const [incomingCall, setIncomingCall] = useState(null);
  const [activeCall, setActiveCall] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState("");
  const [duration, setDuration] = useState(0);
  const [isStarting, setIsStarting] = useState(false);

  const currentUserId = getId(user);
  const localStreamRef = useRef(null);
  const peerRef = useRef(null);
  const callRef = useRef(null);
  const incomingRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const iceServersRef = useRef(STUN_FALLBACK);
  const pendingCandidatesRef = useRef([]);


  const stopMedia = useCallback(() => {
    if (peerRef.current) {
      peerRef.current.ontrack = null;
      peerRef.current.onicecandidate = null;
      peerRef.current.close();
      peerRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    pendingCandidatesRef.current = [];
    setIsMuted(false);
    setDuration(0);
  }, []);

  const resetCall = useCallback(() => {
    callRef.current = null;
    incomingRef.current = null;
    setActiveCall(null);
    setIncomingCall(null);
    stopMedia();
  }, [stopMedia]);

  useEffect(() => {
    if (accessToken) return;
    const pending = incomingRef.current;
    const active = callRef.current;
    if (pending && socket?.connected) socket.emit("voice:call:decline", { callId: pending.callId });
    if (active && socket?.connected) socket.emit("voice:call:end", { callId: active.callId });
    resetCall();
  }, [accessToken, resetCall, socket]);

  const persistMicrophoneConsent = useCallback(async () => {
    await invoke("save_voice_permission_consent");
    localStorage.setItem("sm-erp-voice-auto-answer", "true");
  }, []);

  const hasMicrophoneConsent = useCallback(async () => {
    const savedConsent = await invoke("get_voice_permission_consent");
    if (savedConsent) return true;

    // Migrate consent from the previous localStorage-based implementation.
    if (localStorage.getItem("sm-erp-voice-auto-answer") === "true") {
      await persistMicrophoneConsent();
      return true;
    }
    return false;
  }, [persistMicrophoneConsent]);

  const ensureMicrophone = useCallback(async () => {
    if (localStreamRef.current) return localStreamRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone access is unavailable in this Windows WebView.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    localStreamRef.current = stream;
    return stream;
  }, []);

  const emitSignal = useCallback((call, signal) => {
    if (!call || !socket?.connected) return;
    socket.emit("voice:call:signal", {
      callId: call.callId,
      toUserId: call.peerId,
      signal,
    }, (result) => {
      if (result && !result.success) setError(result.message || "Could not send call signal.");
    });
  }, [socket]);

  const createPeerConnection = useCallback((call) => {
    if (peerRef.current) return peerRef.current;

    const peer = new RTCPeerConnection({ iceServers: iceServersRef.current });
    peerRef.current = peer;

    localStreamRef.current?.getTracks().forEach((track) => {
      peer.addTrack(track, localStreamRef.current);
    });

    peer.onicecandidate = (event) => {
      if (event.candidate) emitSignal(call, { candidate: event.candidate });
    };

    peer.ontrack = (event) => {
      const [stream] = event.streams;
      if (remoteAudioRef.current && stream) {
        remoteAudioRef.current.srcObject = stream;
        remoteAudioRef.current.play().catch(() => {
          setError("Audio is connected. If you cannot hear it, check Windows output volume.");
        });
      }
    };

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "failed") {
        setError("The audio connection failed. Check network connectivity or TURN configuration.");
      }
    };

    return peer;
  }, [emitSignal]);

  const loadVoiceConfig = useCallback(() => new Promise((resolve, reject) => {
    if (!socket?.connected) return reject(new Error("SM ERP server is not connected."));
    socket.timeout(8000).emit("voice:config", (timeoutError, response) => {
      if (timeoutError) return reject(new Error("Could not load voice network configuration."));
      if (!response?.success) return reject(new Error(response?.message || "Voice authentication failed."));
      resolve(response.iceServers?.length ? response.iceServers : STUN_FALLBACK);
    });
  }), [socket]);

  const startCall = useCallback(async (employee) => {
    if (!accessToken || !socket?.connected || isStarting) {
      setError("Connect to SM ERP and sign in before starting a call.");
      return;
    }

    setError("");
    setIsStarting(true);
    try {
      await ensureMicrophone();
      await persistMicrophoneConsent();
      iceServersRef.current = await loadVoiceConfig();
      socket.timeout(10000).emit("voice:call:start", { toUserId: getId(employee) }, (timeoutError, response) => {
        setIsStarting(false);
        if (timeoutError || !response?.success) {
          stopMedia();
          setError(response?.message || "The call could not be started.");
          return;
        }

        const nextCall = {
          callId: response.callId,
          peerId: String(response.recipient.id),
          peerName: response.recipient.name,
          direction: "outgoing",
          status: "ringing",
        };
        callRef.current = nextCall;
        setActiveCall(nextCall);
      });
    } catch (callError) {
      setIsStarting(false);
      stopMedia();
      setError(callError?.message || "Microphone access failed.");
    }
  }, [accessToken, ensureMicrophone, isStarting, loadVoiceConfig, persistMicrophoneConsent, socket, stopMedia]);

  useEffect(() => {
    const handleCallRequest = (event) => {
      const requestedEmployee = event.detail?.employee;
      const requestedUserId = String(event.detail?.userId ?? getId(requestedEmployee));
      const employee = requestedEmployee && getId(requestedEmployee) === requestedUserId
        ? requestedEmployee
        : (Array.isArray(allUsers) ? allUsers : []).find(
            (item) => getId(item) === requestedUserId
          );

      if (!employee || employee.isActive === false) {
        setError("Could not find an active employee for this call. Refresh the user list and try again.");
        return;
      }
      startCall(employee);
    };

    window.addEventListener("sm-erp:voice-call", handleCallRequest);
    return () => window.removeEventListener("sm-erp:voice-call", handleCallRequest);
  }, [allUsers, startCall]);

  const acceptCall = useCallback(async () => {
    const invitation = incomingRef.current;
    if (!invitation) return;

    setError("");
    try {
      await ensureMicrophone();
      await persistMicrophoneConsent();
      iceServersRef.current = await loadVoiceConfig();
      socket.timeout(8000).emit("voice:call:accept", { callId: invitation.callId }, (timeoutError, response) => {
        if (timeoutError || !response?.success) {
          stopMedia();
          setError(response?.message || "This call is no longer available.");
          setIncomingCall(null);
          incomingRef.current = null;
          return;
        }

        const nextCall = {
          callId: invitation.callId,
          peerId: String(invitation.caller.id),
          peerName: invitation.caller.name,
          direction: "incoming",
          status: "connecting",
        };
        callRef.current = nextCall;
        setActiveCall(nextCall);
        setIncomingCall(null);
        incomingRef.current = null;
      });
    } catch (callError) {
      setError(callError?.message || "Microphone access failed.");
    }
  }, [ensureMicrophone, loadVoiceConfig, persistMicrophoneConsent, socket, stopMedia]);

  const declineCall = useCallback(() => {
    const invitation = incomingRef.current;
    if (invitation && socket?.connected) {
      socket.emit("voice:call:decline", { callId: invitation.callId });
    }
    incomingRef.current = null;
    setIncomingCall(null);
  }, [socket]);

  const endCall = useCallback(() => {
    const call = callRef.current;
    if (call && socket?.connected) socket.emit("voice:call:end", { callId: call.callId });
    resetCall();
  }, [resetCall, socket]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  }, [isMuted]);

  useEffect(() => {
    if (!socket || !accessToken || !currentUserId) return undefined;

    const registerVoice = () => {
      socket.timeout(8000).emit("voice:register", (timeoutError, response) => {
        if (timeoutError || !response?.success) {
          setError(response?.message || "Voice service authentication failed.");
        }
      });
    };

    const onIncoming = async (payload) => {
      if (callRef.current || incomingRef.current) {
        socket.emit("voice:call:decline", { callId: payload.callId });
        return;
      }

      incomingRef.current = payload;
      setError("");

      // Auto-answer only after microphone access and consent have been persisted.
      let hasConsent = false;
      try {
        hasConsent = await hasMicrophoneConsent();
      } catch (consentError) {
        setError(consentError?.message || "Could not read saved microphone permission.");
      }
      if (hasConsent) {
        try {
          await ensureMicrophone();
          iceServersRef.current = await loadVoiceConfig();
          socket.timeout(8000).emit("voice:call:accept", { callId: payload.callId }, (timeoutError, response) => {
            if (timeoutError || !response?.success) {
              stopMedia();
              incomingRef.current = null;
              setIncomingCall(null);
              setError(response?.message || "This incoming call is no longer available.");
              return;
            }

            const nextCall = {
              callId: payload.callId,
              peerId: String(payload.caller.id),
              peerName: payload.caller.name,
              direction: "incoming",
              status: "connecting",
            };
            callRef.current = nextCall;
            incomingRef.current = null;
            setIncomingCall(null);
            setActiveCall(nextCall);
          });
          return;
        } catch (permissionError) {
          setError("Microphone permission is required. Accept this call to grant access, then future calls can be answered automatically.");
        }
      }

      setIncomingCall(payload);
    };

    const onAccepted = async (payload) => {
      const call = callRef.current;
      if (!call || call.callId !== payload.callId || call.direction !== "outgoing") return;
      try {
        const peer = createPeerConnection(call);
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        emitSignal(call, { type: peer.localDescription.type, sdp: peer.localDescription.sdp });
        const updated = { ...call, status: "connecting" };
        callRef.current = updated;
        setActiveCall(updated);
      } catch (callError) {
        setError(callError?.message || "Could not establish the audio connection.");
      }
    };

    const onSignal = async (payload) => {
      const call = callRef.current;
      if (!call || call.callId !== payload.callId) return;

      try {
        const peer = createPeerConnection(call);
        const signal = payload.signal || {};

        if (signal.type === "offer" || signal.type === "answer") {
          await peer.setRemoteDescription(new RTCSessionDescription(signal));
          const queued = pendingCandidatesRef.current;
          pendingCandidatesRef.current = [];
          for (const candidate of queued) {
            await peer.addIceCandidate(new RTCIceCandidate(candidate));
          }

          if (signal.type === "offer") {
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            emitSignal(call, { type: peer.localDescription.type, sdp: peer.localDescription.sdp });
          }
        } else if (signal.candidate) {
          if (peer.remoteDescription) {
            await peer.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } else {
            pendingCandidatesRef.current.push(signal.candidate);
          }
        }
      } catch (signalError) {
        setError(signalError?.message || "Audio negotiation failed.");
      }
    };

    const onEnded = (payload) => {
      if (callRef.current?.callId === payload.callId) {
        resetCall();
        if (payload.reason === "no-answer") setError("No answer. The call timed out.");
        else if (payload.reason === "disconnected") setError("The other employee disconnected.");
      }
      if (incomingRef.current?.callId === payload.callId) {
        incomingRef.current = null;
        setIncomingCall(null);
      }
    };

    const onDeclined = (payload) => {
      if (callRef.current?.callId === payload.callId) {
        resetCall();
        setError("The employee declined your call.");
      }
    };

    socket.on("connect", registerVoice);
    if (socket.connected) registerVoice();
    socket.on("voice:call:incoming", onIncoming);
    socket.on("voice:call:accepted", onAccepted);
    socket.on("voice:call:signal", onSignal);
    socket.on("voice:call:ended", onEnded);
    socket.on("voice:call:declined", onDeclined);

    return () => {
      socket.off("connect", registerVoice);
      socket.off("voice:call:incoming", onIncoming);
      socket.off("voice:call:accepted", onAccepted);
      socket.off("voice:call:signal", onSignal);
      socket.off("voice:call:ended", onEnded);
      socket.off("voice:call:declined", onDeclined);
    };
  }, [accessToken, createPeerConnection, currentUserId, emitSignal, ensureMicrophone, hasMicrophoneConsent, loadVoiceConfig, resetCall, socket, stopMedia]);

  useEffect(() => {
    if (!activeCall) return undefined;
    const timer = window.setInterval(() => {
      if (peerRef.current?.connectionState === "connected") {
        setDuration((value) => value + 1);
        if (callRef.current?.status !== "connected") {
          const updated = { ...callRef.current, status: "connected" };
          callRef.current = updated;
          setActiveCall(updated);
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCall]);

  useEffect(() => () => {
    const call = callRef.current;
    if (call && socket?.connected) socket.emit("voice:call:end", { callId: call.callId });
    stopMedia();
  }, [socket, stopMedia]);

  if (!user || !accessToken) return null;

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {incomingCall && !activeCall && (
        <section className="fixed right-6 top-6 z-[100] w-[340px] max-w-[calc(100vw-32px)] rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><PhoneIncoming size={21} /></div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">Incoming voice call</p>
              <p className="truncate text-xs text-slate-600">{incomingCall.caller?.name || "SM ERP employee"}</p>
              <p className="text-[11px] text-slate-400">{incomingCall.caller?.designation || "SM ERP"}</p>
            </div>
          </div>
          {error && <p className="mt-3 text-xs text-rose-600">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button onClick={declineCall} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100"><PhoneOff size={16} /> Decline</button>
            <button onClick={acceptCall} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Phone size={16} /> Accept</button>
          </div>
        </section>
      )}

      {activeCall && (
        <section className="fixed bottom-6 right-6 z-[100] w-[320px] max-w-[calc(100vw-32px)] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Volume2 size={21} /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900">{activeCall.peerName}</p>
              <p className="text-xs text-slate-500">
                {activeCall.status === "ringing" ? "Calling..." : activeCall.status === "connected" ? `Connected · ${formatDuration(duration)}` : "Connecting audio..."}
              </p>
            </div>
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </div>
          {error && <p className="mt-3 text-xs text-rose-600">{error}</p>}
          <div className="mt-4 flex items-center justify-center gap-3">
            <button onClick={toggleMute} className={`rounded-full p-3 ${isMuted ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`} title={isMuted ? "Unmute microphone" : "Mute microphone"}>
              {isMuted ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
            <button onClick={endCall} className="rounded-full bg-rose-600 p-3 text-white hover:bg-rose-700" title="End call"><PhoneOff size={19} /></button>
          </div>
        </section>
      )}

      {error && !incomingCall && !activeCall && (
        <div className="fixed bottom-20 right-6 z-[95] flex max-w-[340px] items-center gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs text-rose-700 shadow-xl">
          <span className="flex-1">{error}</span>
          <button onClick={() => setError("")} aria-label="Dismiss error"><X size={14} /></button>
        </div>
      )}
    </>
  );
}
