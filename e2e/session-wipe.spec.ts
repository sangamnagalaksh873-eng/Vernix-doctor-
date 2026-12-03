import { expect, test, type Page } from '@playwright/test';

const apiOrigin = 'http://127.0.0.1:5173';
const sessionIds = new Set<string>();

async function startSession(page: Page): Promise<string> {
  await page.goto('/');
  const sessionCreated = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/sessions') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: /start checkup/i }).click();
  const sessionResponse = await sessionCreated;
  const responseBody = await sessionResponse.text();
  expect(
    sessionResponse.ok(),
    `Session creation failed (${sessionResponse.status()}): ${responseBody}`,
  ).toBeTruthy();
  const { id: sessionId } = JSON.parse(responseBody) as { id: string };
  expect(sessionId).toBeTruthy();
  sessionIds.add(sessionId);

  await page.getByLabel(/clinical information/i).check();
  await page.getByLabel(/rash photography/i).check();
  await page.getByRole('button', { name: /agree and continue/i }).click();
  return sessionId;
}

async function installBrowserMocks(
  page: Page,
  usePoorQualityCamera = false,
): Promise<void> {
  await page.addInitScript((usePoorImage) => {
    Object.defineProperty(window, 'SpeechRecognition', {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(window, 'webkitSpeechRecognition', {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          if (usePoorImage) {
            const canvas = document.createElement('canvas');
            canvas.width = 640;
            canvas.height = 480;
            const context = canvas.getContext('2d');
            if (!context) {
              throw new Error('Test camera could not create a frame.');
            }
            context.fillStyle = '#000';
            context.fillRect(0, 0, canvas.width, canvas.height);
            return canvas.captureStream(5);
          }
          throw new Error('Test camera unavailable.');
        },
      },
    });
  }, usePoorQualityCamera);
}

async function continueToPhotoFallback(
  page: Page,
  capturePoorImage = false,
): Promise<void> {
  await page.getByRole('button', { name: /use demo transcript/i }).click();
  await page.getByRole('button', { name: /confirm transcript/i }).click();
  await expect(page.getByText(/transcript confirmed/i)).toBeVisible();
  await page.getByRole('button', { name: /continue to rash camera/i }).click();
  if (capturePoorImage) {
    await page.getByRole('button', { name: /capture photo/i }).click();
    await expect(page.getByText(/photo quality: poor/i)).toBeVisible();
  }
  await page
    .getByRole('button', { name: /continue without photo category/i })
    .click();
  await expect(
    page.getByRole('heading', {
      name: /continue without an image category or analyzer/i,
    }),
  ).toBeVisible();
}

async function deferBloodTests(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: /defer blood tests and proceed/i })
    .click();
}

async function answerSafetyChecks(
  page: Page,
  chestPain: 'Confirmed' | 'Denied' = 'Denied',
): Promise<void> {
  const questions = [
    'Are you experiencing chest pain?',
    'Are you having difficulty breathing?',
    'Have you had sudden, severe dizziness?',
    'Are you feeling confused?',
    'Do you have high fever together with confusion, severe weakness, or unusual drowsiness?',
  ];
  for (const question of questions) {
    await page
      .getByLabel(question)
      .selectOption(question === questions[0] ? chestPain : 'Denied');
  }
}

async function runSafetyChecks(page: Page): Promise<void> {
  await page.getByRole('button', { name: /run safety checks/i }).click();
}

async function runCoreVitals(page: Page): Promise<void> {
  for (const testName of [
    'Systolic blood pressure',
    'Diastolic blood pressure',
    'Heart rate',
    'Oxygen saturation',
    'Temperature',
  ]) {
    const testCard = page.locator('.test-card').filter({ hasText: testName });
    await testCard.getByRole('button', { name: /start test/i }).click();
    await expect(testCard.getByText(/validated/i)).toBeVisible();
  }
}

async function createReport(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: /validate & proceed to summary/i })
    .click();
  await expect(
    page.getByRole('heading', { name: /health summary report/i }),
  ).toBeVisible();
  for (const section of [
    '1. Patient-Reported Facts',
    '2. Measured Device Findings',
    '3. AI Interpretation — Not a Diagnosis — Requires RMP review',
    '4. Clinician-Led Next Steps',
  ]) {
    await expect(page.getByRole('heading', { name: section })).toBeVisible();
  }
  await expect(
    page.getByText(/only an authenticated RMP can review and sign it/i),
  ).toBeVisible();
}

async function browserPersistenceCounts(page: Page) {
  return page.evaluate(async () => ({
    localStorage: window.localStorage.length,
    sessionStorage: window.sessionStorage.length,
    indexedDb:
      typeof window.indexedDB.databases === 'function'
        ? (await window.indexedDB.databases()).length
        : null,
    caches: 'caches' in window ? (await window.caches.keys()).length : null,
  }));
}

async function signInAsDemoRmp(page: Page): Promise<void> {
  await page.goto('/rmp/login');
  await page
    .getByLabel(/medical council registration number or email/i)
    .fill('dr.vinod.kumar@example.test');
  await page.getByLabel('Password').fill('e2e-only-rmp-password-2026');
  await page.getByRole('button', { name: /continue to otp/i }).click();
  const otpText = page.getByText(/visible only in this non-production demo/i);
  await expect(otpText).toBeVisible();
  const otp = (await otpText.textContent())?.match(/\b\d{6}\b/)?.[0];
  expect(otp).toBeTruthy();
  await page.getByLabel('One-time password').fill(otp ?? '');
  await page.getByRole('button', { name: /verify and sign in/i }).click();
  await expect(
    page.getByRole('heading', { name: /patient review queue/i }),
  ).toBeVisible();
}

test.beforeEach(async ({ page }, testInfo) => {
  await installBrowserMocks(
    page,
    testInfo.title.includes('unusable captured photo'),
  );
  await expect
    .poll(
      async () =>
        await page.request
          .get('http://127.0.0.1:3000/api/health')
          .then((response) => response.status())
          .catch(() => 0),
      { timeout: 60_000 },
    )
    .toBe(200);
});

test.afterEach(async ({ request }) => {
  for (const sessionId of sessionIds) {
    const response = await request.delete(
      `${apiOrigin}/api/sessions/${sessionId}`,
    );
    expect([200, 204, 404]).toContain(response.status());
  }
  sessionIds.clear();
});

test('kiosk report can be reviewed and signed by an authenticated RMP', async ({
  page,
}) => {
  const sessionId = await startSession(page);
  await continueToPhotoFallback(page);
  await deferBloodTests(page);
  await answerSafetyChecks(page);
  await runSafetyChecks(page);
  await expect(
    page.getByText(/this is not a medical clearance/i),
  ).toBeVisible();
  await page.getByRole('button', { name: /start guided tests/i }).click();
  await runCoreVitals(page);
  await createReport(page);

  await signInAsDemoRmp(page);
  await expect(
    page.getByText('Karthik R., 32M · synthetic demo patient'),
  ).toBeVisible();
  const patientId = `VIN-${sessionId.slice(0, 8).toUpperCase()}`;
  const caseRow = page.getByRole('row').filter({ hasText: patientId });
  await expect(caseRow).toBeVisible();
  await caseRow.getByRole('link', { name: /review case/i }).click();
  await expect(
    page.getByRole('heading', { name: `Patient case ${patientId}` }),
  ).toBeVisible();

  await page.goto(`/rmp/sign/${sessionId}`);
  await page
    .getByLabel('Notes for the final report')
    .fill('Reviewed the patient-reported facts and measured findings.');
  await page
    .getByLabel('Clinical rationale')
    .fill(
      'The patient is stable for routine follow-up based on the reviewed case.',
    );
  await page
    .getByRole('button', { name: /sign & issue final report/i })
    .click();
  await expect(page.getByText(/decision signed/i)).toBeVisible();
  await expect(page.getByText(/hmac-sha256 signature/i)).toBeVisible();
});

test('red-flag triage escalates and keeps guided tests locked', async ({
  page,
}) => {
  await startSession(page);
  await continueToPhotoFallback(page);
  await deferBloodTests(page);
  await answerSafetyChecks(page, 'Confirmed');
  await runSafetyChecks(page);

  await expect(
    page.getByText(/stop guided tests and seek urgent help/i),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Call 108', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /start guided tests/i }),
  ).toBeDisabled();
});

test('unusable captured photo uses the no-category fallback', async ({
  page,
}) => {
  await startSession(page);
  await continueToPhotoFallback(page, true);

  await expect(page.getByText('AI image category: Unknown')).toBeVisible();
  await expect(page.getByText('Insufficient lighting')).toBeVisible();
  await expect(
    page.getByText(
      /no image category is inferred when a photo is unusable or unavailable/i,
    ),
  ).toBeVisible();
});

test('staff manual readings remain labelled in the report', async ({
  page,
}) => {
  await startSession(page);
  await continueToPhotoFallback(page);
  await page.getByLabel('Staff ID').fill('STAFF-E2E-01');
  await page.getByLabel('RBS (mg/dL)').fill('160');
  await page.getByLabel('Hb (g/dL)').fill('13.4');
  await page.getByRole('button', { name: /save manual readings/i }).click();

  await answerSafetyChecks(page);
  await runSafetyChecks(page);
  await expect(
    page.getByText(/this is not a medical clearance/i),
  ).toBeVisible();
  await page.getByRole('button', { name: /start guided tests/i }).click();
  await runCoreVitals(page);
  await createReport(page);
  await expect(page.getByText('RBS', { exact: true })).toBeVisible();
  await expect(page.getByText('160 mg/dL', { exact: true })).toBeVisible();
  await expect(page.getByText('HB', { exact: true })).toBeVisible();
  await expect(page.getByText('13.4 g/dL', { exact: true })).toBeVisible();
  await expect(page.getByText('MANUAL').first()).toBeVisible();
});

test('declining consent deletes the session and browser storage', async ({
  page,
}) => {
  await page.goto('/');
  const sessionCreated = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/sessions') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: /start checkup/i }).click();
  const sessionResponse = await sessionCreated;
  const responseBody = await sessionResponse.text();
  expect(
    sessionResponse.ok(),
    `Session creation failed (${sessionResponse.status()}): ${responseBody}`,
  ).toBeTruthy();
  const { id: sessionId } = JSON.parse(responseBody) as { id: string };
  sessionIds.add(sessionId);

  await page.getByRole('button', { name: /decline and exit/i }).click();
  await expect(page).toHaveURL(/kiosk\/welcome/);
  await expect(page.getByText('Session: —', { exact: true })).toBeVisible();
  await expect
    .poll(() => browserPersistenceCounts(page))
    .toEqual({ localStorage: 0, sessionStorage: 0, indexedDb: 0, caches: 0 });
  await expect
    .poll(async () => {
      const response = await page.request.get(
        `${apiOrigin}/api/sessions/${sessionId}`,
      );
      return response.status();
    })
    .toBe(404);
});

test('session timeout clears browser and API session data', async ({
  page,
}) => {
  await page.clock.install();
  const sessionId = await startSession(page);
  await page.clock.runFor(600_000);

  await expect(
    page.getByText(/session ended & personal data cleared/i),
  ).toBeVisible();
  await expect(page.getByText('Session: —', { exact: true })).toBeVisible();
  await expect
    .poll(() => browserPersistenceCounts(page))
    .toEqual({ localStorage: 0, sessionStorage: 0, indexedDb: 0, caches: 0 });
  await expect
    .poll(async () => {
      const response = await page.request.get(
        `${apiOrigin}/api/sessions/${sessionId}`,
      );
      return response.status();
    })
    .toBe(404);
});

test('kiosk completion clears local data and deletes the session', async ({
  page,
}) => {
  const sessionId = await startSession(page);
  await continueToPhotoFallback(page);
  await deferBloodTests(page);
  await answerSafetyChecks(page);
  await runSafetyChecks(page);
  await page.getByRole('button', { name: /start guided tests/i }).click();
  await runCoreVitals(page);
  await createReport(page);
  await page.getByRole('button', { name: /finish & reset kiosk/i }).click();

  await expect(
    page.getByText(/session record and kiosk-local data have been cleared/i),
  ).toBeVisible();
  await expect
    .poll(() => browserPersistenceCounts(page))
    .toEqual({ localStorage: 0, sessionStorage: 0, indexedDb: 0, caches: 0 });
  await expect(page.getByText('Session: —', { exact: true })).toBeVisible();
  await expect
    .poll(async () => {
      const response = await page.request.get(
        `${apiOrigin}/api/sessions/${sessionId}`,
      );
      return response.status();
    })
    .toBe(404);
});
