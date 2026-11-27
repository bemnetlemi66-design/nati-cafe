import type { Response } from 'express';

interface SseClient {
  id: string;
  res: Response;
  userId?: number;
  role?: 'customer' | 'admin' | 'rider';
  orderNumber?: string;
}

const clients = new Map<string, SseClient>();

export function registerSseClient(client: SseClient): void {
  clients.set(client.id, client);
}

export function unregisterSseClient(id: string): void {
  clients.delete(id);
}

function safeWrite(client: SseClient, payload: string): void {
  if (client.res.writableEnded || client.res.destroyed) {
    clients.delete(client.id);
    return;
  }
  try {
    client.res.write(payload);
  } catch {
    clients.delete(client.id);
  }
}

export function broadcastEvent(
  eventName: string,
  data: Record<string, unknown>,
  target: { userId?: number | null; orderNumber?: string; adminOnly?: boolean }
): void {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  const isDeliveryOrderUpdate =
    eventName === 'order:updated' && data.fulfillment_type === 'delivery';

  for (const client of clients.values()) {
    const matchesAdmin = client.role === 'admin';
    const matchesRider = client.role === 'rider' && isDeliveryOrderUpdate;
    const matchesUser = Boolean(target.userId && client.userId === target.userId);
    const matchesOrder = Boolean(target.orderNumber && client.orderNumber === target.orderNumber);

    if (target.adminOnly) {
      if (matchesAdmin) {
        safeWrite(client, payload);
      }
      continue;
    }

    if (matchesAdmin || matchesRider || matchesUser || matchesOrder) {
      safeWrite(client, payload);
    }
  }
}
