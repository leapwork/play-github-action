import * as core from '@actions/core';
import { triggerRunlist } from './trigger';

function asOutput(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  return String(value);
}

export async function run(): Promise<void> {
  try {
    const triggerUrl = core.getInput('trigger-url', { required: true });
    const triggerSecret = core.getInput('trigger-secret', { required: true });
    core.setSecret(triggerSecret);

    const body = await triggerRunlist(triggerUrl, triggerSecret);

    const runId = asOutput(body.runId);
    const runlistName = asOutput(body.ownerAssetName);

    core.setOutput('run-id', runId);
    core.setOutput('run-log-id', asOutput(body.triggerRunLogId));
    core.setOutput('runlist-name', runlistName);
    core.setOutput('response', JSON.stringify(body));

    core.info(`Triggered runlist "${runlistName}" (run ID: ${runId}).`);
  } catch (error: unknown) {
    const message = error instanceof Error && error.message
      ? error.message
      : 'Leapwork trigger failed.';
    core.setFailed(message);
  }
}

void run();
