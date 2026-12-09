import { io } from 'socket.io-client';

const RAW_API_BASE =
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_BASE ||
  '';
const SOCKET_URL = RAW_API_BASE ? RAW_API_BASE.replace(/\/+$/, '') : '/';

export const socket = io(SOCKET_URL, {
  transports: ['websocket', 'polling'],
  autoConnect: true,
  reconnection: true,
  reconnectionDelay: 1000,
});
