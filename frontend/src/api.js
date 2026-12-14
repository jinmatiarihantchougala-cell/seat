import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api' });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('seatwise-token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export async function request(url, options = {}) {
  const response = await api({ url, ...options });
  return response.data;
}

export function getError(error) {
  return error?.response?.data?.message || error?.message || 'Something went wrong. Please try again.';
}

export default api;
