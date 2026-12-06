if (Object.hasOwn(process.env, 'OWNHEALTH_BROWSER_GREP')) {
  process.stderr.write(
    '\n!!! pnpm verify refuses OWNHEALTH_BROWSER_GREP: unset it to run the full browser suite. !!!\n',
  );
  process.exitCode = 1;
}
