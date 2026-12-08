import { expect, test as base, type Browser, type BrowserContext } from '@playwright/test';

/**
 * Console output that is expected and harmless. Kept deliberately small: anything
 * else logged as an error, any uncaught page error and any hydration warning fails
 * the test.
 */
export const ALLOWED_CONSOLE_ERRORS: readonly RegExp[] = [
  // Chromium logs every non-2xx fetch; tests deliberately provoke 401, 409, 422 and
  // 5xx responses and aborted requests. The UI's handling of them is asserted directly.
  /^Failed to load resource: /,
];

const HYDRATION = /hydrat|did not match|Minified React error #(418|423|425)/i;

/** Records console errors, page errors and hydration warnings from every context. */
function watch(context: BrowserContext, problems: string[]) {
  context.on('console', (message) => {
    const text = message.text();
    const relevant =
      message.type() === 'error' || (message.type() === 'warning' && HYDRATION.test(text));
    if (!relevant || ALLOWED_CONSOLE_ERRORS.some((pattern) => pattern.test(text))) return;
    problems.push(`console.${message.type()}: ${text} (${message.page()?.url() ?? 'no page'})`);
  });
  context.on('weberror', (error) => {
    problems.push(`page error: ${error.error().message} (${error.page()?.url() ?? 'no page'})`);
  });
}

export const test = base.extend<{ consoleGuard: void }>({
  consoleGuard: [
    async ({ browser, context }, provide) => {
      const problems: string[] = [];
      watch(context, problems);
      // Most tests create isolated contexts; browser.newPage() also goes through newContext.
      const newContext = browser.newContext.bind(browser);
      const patched: Browser['newContext'] = async (options) => {
        const created = await newContext(options);
        watch(created, problems);
        return created;
      };
      browser.newContext = patched;
      try {
        await provide();
      } finally {
        browser.newContext = newContext;
      }
      expect(problems, 'console errors, page errors or hydration warnings').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
