const core = require('@actions/core');
const { triggerRunlist } = require('./trigger');

function asOutput(value) {
  if (value === undefined || value === null) {
    return '';
  }
  return String(value);
}

async function run() {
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
  } catch (error) {
    const message = error && error.message ? error.message : 'Leapwork trigger failed.';
    core.setFailed(message);
  }
}

run();

module.exports = {
  run,
};
