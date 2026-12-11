const REQUEST_TIMEOUT_MS = 30_000;
const MAX_ERROR_BODY_LENGTH = 500;

function redact(text, secret) {
  const value = text == null ? '' : String(text);
  if (!secret) {
    return value;
  }
  return value.split(secret).join('***');
}

function excerpt(text) {
  if (!text) {
    return '';
  }
  if (text.length <= MAX_ERROR_BODY_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_ERROR_BODY_LENGTH)}...`;
}

function validateTriggerUrl(triggerUrl) {
  if (typeof triggerUrl !== 'string' || triggerUrl.trim() === '') {
    throw new Error('trigger-url is required.');
  }

  let parsed;
  try {
    parsed = new URL(triggerUrl);
  } catch {
    throw new Error('trigger-url is not a valid URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('trigger-url must use HTTPS.');
  }

  return parsed.href;
}

function isTimeoutError(error) {
  return Boolean(error) && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

/**
 * POST to a Leapwork Play trigger URL. No request body is sent.
 * fetchImpl is injectable so tests never call a real endpoint.
 */
async function triggerRunlist(triggerUrl, triggerSecret, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const url = validateTriggerUrl(triggerUrl);

  if (typeof triggerSecret !== 'string' || triggerSecret.length === 0) {
    throw new Error('trigger-secret is required.');
  }

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'x-trigger-secret': triggerSecret,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new Error(`Leapwork trigger request timed out after ${timeoutMs / 1000} seconds.`);
    }
    const detail = redact(error && error.message ? error.message : 'Unknown network error', triggerSecret);
    throw new Error(`Failed to reach the Leapwork trigger URL: ${detail}`);
  }

  let rawBody = '';
  try {
    rawBody = await response.text();
  } catch (error) {
    const detail = redact(error && error.message ? error.message : 'could not read the response body', triggerSecret);
    throw new Error(`Leapwork trigger response could not be read: ${detail}`);
  }

  const safeExcerpt = excerpt(redact(rawBody, triggerSecret));

  if (!response.ok) {
    const detail = safeExcerpt ? ` Response: ${safeExcerpt}` : '';
    throw new Error(`Leapwork trigger failed with HTTP ${response.status}.${detail}`);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    const detail = safeExcerpt ? ` Response: ${safeExcerpt}` : '';
    throw new Error(`Leapwork trigger returned invalid JSON.${detail}`);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body) || body.status !== 'success') {
    const apiMessage = body && typeof body === 'object' && !Array.isArray(body) && typeof body.message === 'string'
      ? redact(body.message, triggerSecret)
      : 'the response status was not success';
    throw new Error(`Leapwork trigger was not successful: ${apiMessage}`);
  }

  return body;
}

module.exports = {
  REQUEST_TIMEOUT_MS,
  redact,
  validateTriggerUrl,
  triggerRunlist,
};
