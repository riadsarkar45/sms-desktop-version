import { useEffect, useState } from "react";
import useAxiosPrivate from "../UseAxiosPrivate";
import { useAuth } from "../../auth/AuthContext";

const UseAllUsers = () => {
  const axiosPrivate = useAxiosPrivate();
  const { user } = useAuth();
  const authenticatedUserId = String(user?.id ?? user?._id ?? user?.userId ?? "");
  const [allUsers, setAllUsers] = useState([]);
  const [optionalUserId, setOptionalUserId] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    const fetchAllUser = async () => {
      if (!user) return;

      try {
        setIsLoading(true);
        const url = optionalUserId
          ? `/api/all-users/${optionalUserId}`
          : `/api/all-users`;

        const response = await axiosPrivate.get(url, {
          signal: controller.signal,
        });

        setAllUsers(response.data);
      } catch (err) {
        if (err.name !== "CanceledError" && err.code !== "ERR_CANCELED") {
          console.error("Failed to fetch users:", err);
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };

    fetchAllUser();

    return () => {
      controller.abort();
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticatedUserId, optionalUserId, refreshKey]);

  return {
    allUsers,
    setOptionalUserId,
    refreshUsers: () => setRefreshKey((key) => key + 1),
    isLoading,
  };
};

export default UseAllUsers;
