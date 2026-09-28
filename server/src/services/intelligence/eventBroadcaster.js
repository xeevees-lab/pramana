import { EventEmitter } from 'events';

/**
 * EventBroadcaster
 * Native in-memory Event emitter for real-time Server-Sent Events (SSE) push channel.
 * Gracefully fans out live updates across all active HTTP SSE connections.
 */
class EventBroadcaster extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(200);
    this.recentBuffer = [];
    this.maxBufferSize = 50;
  }

  /**
   * Broadcast an event to all connected clients and keep a rolling recent buffer.
   * @param {string} eventType - 'event_created' | 'event_updated' | 'claim_verified' | 'live_wire'
   * @param {object} payload - Structured event payload
   */
  broadcast(eventType, payload) {
    const message = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      eventType,
      timestamp: new Date().toISOString(),
      data: payload,
    };

    // Keep rolling buffer for newly connecting clients
    this.recentBuffer.unshift(message);
    if (this.recentBuffer.length > this.maxBufferSize) {
      this.recentBuffer.pop();
    }

    this.emit('broadcast', message);
  }

  /**
   * Return recent buffered messages for initial client catch-up.
   * @param {number} limit
   * @returns {Array<object>}
   */
  getRecentMessages(limit = 10) {
    return this.recentBuffer.slice(0, limit);
  }
}

export const eventBroadcaster = new EventBroadcaster();
export default eventBroadcaster;
