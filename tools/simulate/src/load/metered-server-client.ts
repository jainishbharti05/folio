import { ServerClient } from '../server-client';

/** Counts what goes over the sockets, without the few bytes of WebSocket framing. */
export class MeteredServerClient extends ServerClient {
  bytesReceived = 0;
  bytesSent = 0;

  override openSocket(cookie: string): WebSocket {
    const socket = super.openSocket(cookie);
    socket.addEventListener('message', ({ data }: MessageEvent<ArrayBuffer>) => {
      this.bytesReceived += data.byteLength;
    });
    const send = socket.send.bind(socket);
    socket.send = (data) => {
      this.bytesSent += (data as Uint8Array).byteLength;
      send(data);
    };
    return socket;
  }
}
