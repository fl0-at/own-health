for (const variable of ['OWNHEALTH_BROWSER_GREP', 'OWNHEALTH_BROWSER_REPEAT']) {
  if (Object.hasOwn(process.env, variable)) {
    process.stderr.write(
      `\n!!! pnpm verify refuses ${variable}: unset it to run the full browser suite. !!!\n`,
    );
    process.exitCode = 1;
  }
}
