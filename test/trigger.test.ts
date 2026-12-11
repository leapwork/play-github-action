import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  triggerRunlist,
  type TriggerFetch,
  type TriggerHttpResponse,
  type TriggerOptions,
} from '../src/trigger';

const TRIGGER_URL = 'https://example.test/trigger';
const TRIGGER_SECRET = 'test-trigger-secret';

interface SuccessPayload {
  status: 'success';
  message: string;
  ownerAssetType: string;
  ownerAssetId: number;
  ownerAssetName: string;
  triggerRegistrationId: number;
  triggerRunLogId: number;
  runId: string;
  agentTaskId: null;
}

interface FetchCall {
  url: string;
  options: RequestInit;
}

type MockResult = TriggerHttpResponse | Error | (() => TriggerHttpResponse | Promise<TriggerHttpResponse>);

function successPayload(): SuccessPayload {
  return {
    status: 'success',
    message: 'Runlist was triggered to run.',
    ownerAssetType: 'runlist',
    ownerAssetId: 1,
    ownerAssetName: 'Example runlist',
    triggerRegistrationId: 2,
    triggerRunLogId: 3,
    runId: 'exampleRunId',
    agentTaskId: null,
  };
}

function jsonResponse(status: number, body: unknown): TriggerHttpResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text(): Promise<string> {
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
  };
}

function mockFetch(result: MockResult): { fetchImpl: TriggerFetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetchImpl: TriggerFetch = async (url, options) => {
    calls.push({ url, options });
    if (typeof result === 'function') {
      return result();
    }
    if (result instanceof Error) {
      throw result;
    }
    return result;
  };
  return { fetchImpl, calls };
}

async function expectFailure(
  options: TriggerOptions,
  assertion: (error: Error) => void,
): Promise<void> {
  await assert.rejects(
    () => triggerRunlist(TRIGGER_URL, TRIGGER_SECRET, options),
    (error: unknown) => {
      if (!(error instanceof Error)) {
        return false;
      }
      assertion(error);
      assert.equal(error.message.includes(TRIGGER_SECRET), false);
      assert.equal(error.message.includes('x-trigger-secret'), false);
      return true;
    },
  );
}

describe('triggerRunlist', () => {
  it('returns a successful payload and posts without a body', async () => {
    const payload = successPayload();
    const { fetchImpl, calls } = mockFetch(jsonResponse(200, payload));

    const body = await triggerRunlist(TRIGGER_URL, TRIGGER_SECRET, { fetchImpl });

    assert.deepEqual(body, payload);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, TRIGGER_URL);
    assert.equal(calls[0].options.method, 'POST');
    assert.deepEqual(calls[0].options.headers, { 'x-trigger-secret': TRIGGER_SECRET });
    assert.equal(Object.hasOwn(calls[0].options, 'body'), false);
    assert.ok(calls[0].options.signal);
  });

  it('fails on a non-2xx response and redacts the secret from the body excerpt', async () => {
    const { fetchImpl } = mockFetch(jsonResponse(401, `denied ${TRIGGER_SECRET}`));

    await expectFailure({ fetchImpl }, (error) => {
      assert.match(error.message, /HTTP 401/);
      assert.match(error.message, /denied \*\*\*/);
    });
  });

  it('fails when the response is not valid JSON', async () => {
    const { fetchImpl } = mockFetch(jsonResponse(200, 'not-json'));

    await expectFailure({ fetchImpl }, (error) => {
      assert.match(error.message, /invalid JSON/);
    });
  });

  it('fails when the API status is not success', async () => {
    const { fetchImpl } = mockFetch(jsonResponse(200, {
      status: 'error',
      message: `rejected ${TRIGGER_SECRET}`,
    }));

    await expectFailure({ fetchImpl }, (error) => {
      assert.match(error.message, /not successful/);
      assert.match(error.message, /rejected \*\*\*/);
    });
  });

  it('rejects an invalid URL before sending a request', async () => {
    const { fetchImpl, calls } = mockFetch(jsonResponse(200, successPayload()));

    await assert.rejects(
      () => triggerRunlist('not a url', TRIGGER_SECRET, { fetchImpl }),
      /not a valid URL/,
    );
    assert.equal(calls.length, 0);
  });

  it('rejects a non-HTTPS URL before sending a request', async () => {
    const { fetchImpl, calls } = mockFetch(jsonResponse(200, successPayload()));

    await assert.rejects(
      () => triggerRunlist('http://example.test/trigger', TRIGGER_SECRET, { fetchImpl }),
      /must use HTTPS/,
    );
    assert.equal(calls.length, 0);
  });

  it('fails with a network error that does not include the secret', async () => {
    const networkError = new Error(`connect failed ${TRIGGER_SECRET}`);
    const { fetchImpl } = mockFetch(networkError);

    await expectFailure({ fetchImpl }, (error) => {
      assert.match(error.message, /Failed to reach the Leapwork trigger URL/);
      assert.match(error.message, /connect failed \*\*\*/);
    });
  });

  it('fails when the request times out', async () => {
    const timeoutError = new Error('The operation was aborted due to timeout');
    timeoutError.name = 'TimeoutError';
    const { fetchImpl } = mockFetch(timeoutError);

    await expectFailure({ fetchImpl, timeoutMs: 30_000 }, (error) => {
      assert.match(error.message, /timed out after 30 seconds/);
    });
  });
});
