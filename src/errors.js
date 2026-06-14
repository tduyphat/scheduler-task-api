export function httpError(statusCode, message, details) {
  const error = new Error(message);
  error.statusCode = statusCode;

  if (details !== undefined) {
    error.details = details;
  }

  return error;
}

export function isHttpError(error) {
  return Boolean(error && typeof error.statusCode === 'number');
}

export function errorMessage(error) {
  if (!error) {
    return 'Unknown error';
  }

  return error.message || String(error);
}

export function errorDetails(error) {
  if (!error) {
    return undefined;
  }

  if (error.details !== undefined) {
    return error.details;
  }

  return undefined;
}
