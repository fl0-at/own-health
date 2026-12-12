for (const variable of [
  'OWNHEALTH_BROWSER_GREP',
  'OWNHEALTH_BROWSER_REPEAT',
  'OWNHEALTH_INTEGRATION_PART',
  'OWNHEALTH_BROWSER_SHARD',
]) {
  if (Object.hasOwn(process.env, variable)) {
    process.stderr.write(
      `\n!!! pnpm verify refuses ${variable}: unset it to run every integration suite in full. !!!\n`,
    );
    process.exitCode = 1;
  }
}
