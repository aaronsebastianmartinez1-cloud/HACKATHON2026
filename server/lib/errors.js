'use strict';

class HttpError extends Error {
  constructor(status, body) {
    super(body?.mensaje || `HTTP ${status}`);
    this.status = status;
    this.body = body || {};
  }
}

const solicitudInvalida = (mensaje) => new HttpError(400, { mensaje });

module.exports = { HttpError, solicitudInvalida };
