import axios from 'axios';

const axiosPrivate = axios.create({
    baseURL: "https://erp-eyf7.onrender.com", // main production
    //  baseURL: "https://erp-8-xs1c.onrender.com",
    //  baseURL: "https://erp-7-44h5.onrender.com",
    // baseURL: "http://localhost:3000",
    // baseURL: "https://erp-1-i0wg.onrender.com", // development server
    withCredentials: true,
});

const useAxiosSecureBase = () => {
    return axiosPrivate;
};

export default useAxiosSecureBase;