/**
 * Soundstage — Session Transport
 * Handles socket communication for collective state synchronization.
 */

import { PermissionManager } from "./policy.mjs";

const TRANSPORT_CHANNEL = "module.soundstage";
const MESSAGE_TYPES = {
  COMMAND: "command",
  PORTRAIT: "portrait",
  IMPULSE: "impulse",
  REQUEST_PORTRAIT: "requestPortrait",
  MANDATE: "mandate",
  MANDATE_RESPONSE: "mandateResponse"
};

export class SessionTransport {
  /**
   * @param {PermissionManager} permissionManager
   */
  constructor(permissionManager) {
    this.permissionManager = permissionManager;
    this._listeners = new Map();
    this._pendingRequests = new Map();
    this._registered = false;
  }

  /**
   * Register socket listeners
   * @returns {void}
   */
  registerListeners() {
    if (this._registered) return;
    
    game.socket?.on(TRANSPORT_CHANNEL, (data) => this._handleMessage(data));
    this._registered = true;
    console.log("Soundstage | Transport listeners registered");
  }

  /**
   * Unregister socket listeners
   * @returns {void}
   */
  unregisterListeners() {
    if (!this._registered) return;
    
    game.socket?.off(TRANSPORT_CHANNEL);
    this._registered = false;
    console.log("Soundstage | Transport listeners unregistered");
  }

  /**
   * Send a command to the coordinator
   * @param {Object} command
   * @returns {Promise<Object>}
   */
  async sendCommand(command) {
    const message = {
      type: MESSAGE_TYPES.COMMAND,
      commandId: crypto.randomUUID(),
      timestamp: Date.now(),
      userId: game.user?.id,
      payload: command
    };

    return this._sendAndWait(message);
  }

  /**
   * Broadcast a portrait (state update) to all clients
   * @param {Object} portrait
   * @returns {void}
   */
  broadcastPortrait(portrait) {
    const message = {
      type: MESSAGE_TYPES.PORTRAIT,
      portraitId: crypto.randomUUID(),
      timestamp: Date.now(),
      coordinatorId: game.user?.id,
      payload: portrait
    };

    game.socket?.emit(TRANSPORT_CHANNEL, message);
  }

  /**
   * Broadcast an SFX impulse
   * @param {Object} impulse
   * @returns {void}
   */
  broadcastImpulse(impulse) {
    const message = {
      type: MESSAGE_TYPES.IMPULSE,
      impulseId: crypto.randomUUID(),
      timestamp: Date.now(),
      userId: game.user?.id,
      payload: impulse
    };

    game.socket?.emit(TRANSPORT_CHANNEL, message);
  }

  /**
   * Request current portrait from coordinator
   * @returns {Promise<Object>}
   */
  async requestPortrait() {
    const message = {
      type: MESSAGE_TYPES.REQUEST_PORTRAIT,
      requestId: crypto.randomUUID(),
      timestamp: Date.now(),
      userId: game.user?.id
    };

    return this._sendAndWait(message);
  }

  /**
   * Register a handler for a message type
   * @param {string} type
   * @param {Function} handler
   * @returns {void}
   */
  on(type, handler) {
    if (!this._listeners.has(type)) {
      this._listeners.set(type, []);
    }
    this._listeners.get(type).push(handler);
  }

  /**
   * Unregister a handler
   * @param {string} type
   * @param {Function} handler
   * @returns {void}
   */
  off(type, handler) {
    const handlers = this._listeners.get(type);
    if (handlers) {
      const idx = handlers.indexOf(handler);
      if (idx >= 0) handlers.splice(idx, 1);
    }
  }

  /**
   * Handle incoming message
   * @param {Object} data
   * @private
   */
  _handleMessage(data) {
    const handlers = this._listeners.get(data.type);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(data);
        } catch (error) {
          console.error("Soundstage | Transport handler error:", error);
        }
      }
    }

    // Handle pending requests
    const requestKey = data.responseTo || data.commandId || data.requestId;
    if (requestKey && this._pendingRequests.has(requestKey)) {
      const { resolve, reject, timeout } = this._pendingRequests.get(requestKey);
      clearTimeout(timeout);
      this._pendingRequests.delete(requestKey);
      
      if (data.error) {
        reject(new Error(data.error));
      } else {
        resolve(data.payload);
      }
    }
  }

  /**
   * Send message and wait for response
   * @param {Object} message
   * @private
   */
  _sendAndWait(message) {
    return new Promise((resolve, reject) => {
      const key = message.commandId || message.requestId;
      const timeout = setTimeout(() => {
        this._pendingRequests.delete(key);
        reject(new Error("Transport timeout"));
      }, 5000);

      this._pendingRequests.set(key, { resolve, reject, timeout });
      game.socket?.emit(TRANSPORT_CHANNEL, message);
    });
  }
}

export default SessionTransport;
