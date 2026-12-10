import {
  EntryMutationSchema,
  type EntryMutation,
  type GenericEntry,
  type GenericTracker,
} from '@ownhealth/contracts';
import { formatLocalDateTime } from '@ownhealth/domain';
import { describe, expect, it, vi } from 'vitest';

import { BLOOD_PRESSURE_MESSAGES, bloodPressureAdapter } from './blood-pressure-adapter';
import { numericAdapter, countAdapter as realCountAdapter } from './scalar-adapter';
import {
  DiaryMachine,
  type DiaryConfirmRequest,
  type DiaryOptions,
  type DraftForm,
  type KindAdapter,
  type KindMessages,
} from './diary-machine';

const BP_OPTIONS: DiaryOptions = {
  adapters: { blood_pressure: bloodPressureAdapter },
  defaultTracker: { kind: 'blood_pressure', builtinKey: 'blood_pressure' },
};

const BP_TRACKER = '10000000-0000-4000-8000-000000000001';
const SAVED_ID = '20000000-0000-4000-8000-000000000001';
const OTHER_ID = '20000000-0000-4000-8000-000000000002';
const TIME_ZONE = 'Europe/Berlin';
const RANGE = { fromDate: '2026-03-01', throughDate: '2026-03-01' };
const STAMP = '2026-03-01T08:00:00.000Z';

const bpTracker: GenericTracker = {
  id: BP_TRACKER,
  kind: 'blood_pressure',
  builtinKey: 'blood_pressure',
  name: 'Blood pressure',
  unit: null,
  displayPrecision: null,
  inputMin: null,
  inputMax: null,
  configSchemaVersion: 1,
  archivedAt: null,
  version: 1,
};

function bpEntry(id: string, version = 1, systolicMmhg = 120): GenericEntry {
  return {
    id,
    trackerId: BP_TRACKER,
    data: {
      kind: 'blood_pressure',
      schemaVersion: 1,
      values: { systolicMmhg, diastolicMmhg: 80, pulseBpm: null, arm: null, posture: null },
    },
    occurredAt: STAMP,
    originalTimezone: TIME_ZONE,
    originalUtcOffsetMinutes: 60,
    note: null,
    measurementSessionId: null,
    version,
    createdAt: STAMP,
    updatedAt: STAMP,
  };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function problem(code: string, status: number): Response {
  return json({ code, message: code }, status);
}

function result(entryId: string, outcome: string, resultingVersion = 1): Response {
  return json({ entryId, outcome, resultingVersion });
}

interface Call {
  readonly method: string;
  readonly url: string;
  readonly body: EntryMutation | null;
}

type Responder = () => Response | Promise<Response>;

/**
 * A fake transport: the tracker directory and entry lists answer from fixtures;
 * every other request takes the next queued responder, in order.
 */
function harness(trackers: readonly GenericTracker[] = [bpTracker], options = BP_OPTIONS) {
  const calls: Call[] = [];
  const queue: Responder[] = [];
  const confirms: DiaryConfirmRequest[] = [];
  const answers: boolean[] = [];
  const listed: GenericEntry[] = [];
  const control = { failList: false, locale: 'en' };
  let uuid = 0;
  const machine = new DiaryMachine(
    {
      fetch: async (url, init = {}) => {
        const method = init.method ?? 'GET';
        calls.push({
          method,
          url,
          body: typeof init.body === 'string' ? (JSON.parse(init.body) as EntryMutation) : null,
        });
        if (method === 'GET' && url === '/api/v1/trackers') return json({ trackers });
        if (method === 'GET' && url.startsWith('/api/v1/entries?')) {
          if (control.failList) throw new TypeError('offline');
          const trackerId = new URL(url, 'https://ownhealth.test').searchParams.get('trackerId');
          return json({
            entries: listed.filter((entry) => trackerId === null || entry.trackerId === trackerId),
            nextCursor: null,
          });
        }
        const next = queue.shift();
        if (!next) throw new Error(`Unexpected request ${method} ${url}`);
        return next();
      },
      confirm: (request) => {
        confirms.push(request);
        return Promise.resolve(answers.shift() ?? true);
      },
      locale: () => control.locale,
      randomUUID: () => `90000000-0000-4000-8000-${String(++uuid).padStart(12, '0')}`,
      now: () => '2026-03-01T09:30:00.000Z',
    },
    options,
  );
  const mutations = () => calls.filter((call) => call.method !== 'GET');
  return { machine, calls, mutations, queue, confirms, answers, listed, control };
}

async function ready(trackers?: readonly GenericTracker[], options?: DiaryOptions) {
  const h = harness(trackers, options);
  h.machine.setEnvironment(TIME_ZONE, TIME_ZONE, RANGE);
  h.machine.fillDefaultTime();
  await h.machine.initializeTracker();
  return h;
}

function fillReading(machine: DiaryMachine, systolic = '121'): void {
  machine.updateForm('systolicMmhg', systolic);
  machine.updateForm('diastolicMmhg', '81');
}

const networkDown: Responder = () => Promise.reject(new TypeError('offline'));

describe('cross-tracker history and scalar bounds', () => {
  it('opens a single active tracker directly and offers the chooser only for multiple active trackers', async () => {
    const single = await ready();
    single.machine.openSheet();
    expect(single.machine.getSnapshot()).toMatchObject({ sheetOpen: true, chooserOpen: false });
    const mixed = await ready([bpTracker, countTracker], MIXED_OPTIONS);
    mixed.machine.openSheet();
    expect(mixed.machine.getSnapshot()).toMatchObject({ sheetOpen: false, chooserOpen: true });
    await mixed.machine.chooseTracker(COUNT_TRACKER);
    expect(mixed.machine.getSnapshot()).toMatchObject({
      sheetOpen: true,
      chooserOpen: false,
      draftTrackerId: COUNT_TRACKER,
    });
    const custom = await ready([{ ...bpTracker, archivedAt: STAMP }, countTracker], MIXED_OPTIONS);
    custom.machine.openSheet();
    expect(custom.machine.getSnapshot()).toMatchObject({
      sheetOpen: true,
      chooserOpen: false,
      draftTrackerId: COUNT_TRACKER,
      form: { count: '' },
    });
  });

  it('lists all trackers and filters independently of the draft, with a fresh cursor', async () => {
    const h = await ready([bpTracker, countTracker], MIXED_OPTIONS);
    h.listed.push(bpEntry(SAVED_ID), countEntry(COUNT_ENTRY));
    await h.machine.loadEntries();
    expect(h.machine.getSnapshot().entries).toHaveLength(2);
    const all = new URL(h.calls.at(-1)?.url ?? '', 'https://ownhealth.test');
    expect(all.searchParams.has('trackerId')).toBe(false);
    await h.machine.filterHistory(COUNT_TRACKER);
    const state = h.machine.getSnapshot();
    expect(state.entries.map((entry) => entry.id)).toEqual([COUNT_ENTRY]);
    expect(state.draftTrackerId).toBe(BP_TRACKER);
    const filtered = new URL(h.calls.at(-1)?.url ?? '', 'https://ownhealth.test');
    expect(filtered.searchParams.get('trackerId')).toBe(COUNT_TRACKER);
    expect(filtered.searchParams.get('fromDate')).toBe(RANGE.fromDate);
    expect(filtered.searchParams.get('timeZone')).toBe(TIME_ZONE);
    expect(filtered.searchParams.has('cursor')).toBe(false);
    await h.machine.filterHistory(null);
    expect(h.machine.getSnapshot().entries).toHaveLength(2);
  });

  it('keeps archived entries visible and blocks their mutations in the machine', async () => {
    const archived = { ...countTracker, archivedAt: STAMP };
    const h = await ready([bpTracker, archived], MIXED_OPTIONS);
    h.listed.push(countEntry(COUNT_ENTRY));
    await h.machine.filterHistory(COUNT_TRACKER);
    expect(h.machine.getSnapshot().entries).toHaveLength(1);
    await h.machine.beginEdit(countEntry(COUNT_ENTRY));
    expect(await h.machine.deleteEntry(countEntry(COUNT_ENTRY))).toBe(false);
    expect(h.confirms).toHaveLength(0);
    expect(h.mutations()).toHaveLength(0);
    expect(h.machine.getSnapshot().notice?.message.key).toBe('diary.archivedReadOnly');
    const allArchived = await ready([{ ...bpTracker, archivedAt: STAMP }, archived], MIXED_OPTIONS);
    allArchived.listed.push(countEntry(COUNT_ENTRY));
    await allArchived.machine.loadEntries();
    expect(allArchived.machine.getSnapshot()).toMatchObject({
      trackerReady: false,
      directoryReady: true,
    });
    expect(allArchived.machine.getSnapshot().entries).toHaveLength(1);
  });

  it('sends the existing confirmation flag only after confirmation, resetting it on value changes', async () => {
    const bounded = { ...countTracker, inputMax: '3' };
    const h = await ready([bpTracker, bounded], {
      ...BP_OPTIONS,
      adapters: { ...BP_OPTIONS.adapters, count: realCountAdapter },
    });
    await h.machine.selectTracker(COUNT_TRACKER);
    h.machine.updateForm('value', '4');
    h.answers.push(false);
    await h.machine.submit();
    expect(h.mutations()).toHaveLength(0);
    h.queue.push(() => result('90000000-0000-4000-8000-000000000001', 'created'));
    await h.machine.submit();
    expect(h.mutations()[0]?.body?.payload?.confirmUnusualValue).toBe(true);
    h.machine.updateForm('value', '2');
    expect(h.machine.getSnapshot().confirmedBoundary).toBeNull();
    h.queue.push(() => result('90000000-0000-4000-8000-000000000003', 'created'));
    await h.machine.submit();
    expect(h.mutations()[1]?.body?.payload?.confirmUnusualValue).toBe(false);
  });
});

describe('diary machine: blood-pressure behaviour', () => {
  it('loads the directory, selects the built-in tracker and starts the draft at now', async () => {
    const { machine } = await ready();
    const state = machine.getSnapshot();
    expect(state.trackerReady).toBe(true);
    expect(state.selectedTrackerId).toBe(BP_TRACKER);
    expect(state.trackers).toEqual([bpTracker]);
    expect(state.form.measuredAtLocal).toBe('2026-03-01T10:30:00');
  });

  it('fails setup without a blood-pressure tracker', async () => {
    const { machine } = await ready([{ ...bpTracker, archivedAt: STAMP }]);
    expect(machine.getSnapshot()).toMatchObject({
      trackerReady: false,
      initializing: false,
      error: { key: 'diary.bloodPressure.setupFailed' },
    });
  });

  it('creates a reading, resets the draft and moves the confirmation to the page', async () => {
    const h = await ready();
    fillReading(h.machine);
    h.machine.openSheet();
    h.queue.push(() => result('90000000-0000-4000-8000-000000000001', 'created'));
    await h.machine.submit();

    const [call] = h.mutations();
    expect(call).toMatchObject({ method: 'POST', url: `/api/v1/trackers/${BP_TRACKER}/entries` });
    expect(call?.body).toMatchObject({
      entityId: '90000000-0000-4000-8000-000000000001',
      operation: 'create',
      payload: {
        data: { kind: 'blood_pressure', values: { systolicMmhg: 121, diastolicMmhg: 81 } },
        measurementTime: { measuredAtLocal: '2026-03-01T10:30:00', timeZone: TIME_ZONE },
      },
    });
    expect(h.machine.getSnapshot()).toMatchObject({
      sheetOpen: false,
      notice: { tone: 'success', message: { key: 'diary.mutation.saved' } },
      dashboardRefreshVersion: 1,
      operationId: null,
      formLocked: false,
      form: { systolicMmhg: '', measuredAtLocal: '2026-03-01T10:30:00' },
    });
    expect(h.calls.at(-1)?.url).toContain('/api/v1/entries?');
  });

  it('rejects invalid values without a request', async () => {
    const h = await ready();
    h.machine.updateForm('systolicMmhg', '12.5');
    await h.machine.submit();
    expect(h.mutations()).toHaveLength(0);
    expect(h.machine.getSnapshot().error?.key).toBe('diary.bloodPressure.invalidValues');
  });

  it('forgets a create the server definitely rejected', async () => {
    const h = await ready();
    fillReading(h.machine);
    h.queue.push(() => problem('invalid_request', 422));
    await h.machine.submit();
    expect(h.machine.getSnapshot()).toMatchObject({ operationId: null, formLocked: false });
  });

  it('locks an uncertain create and retries the identical envelope', async () => {
    const h = await ready();
    fillReading(h.machine);
    h.queue.push(networkDown);
    await h.machine.submit();
    expect(h.machine.getSnapshot()).toMatchObject({
      operationId: '90000000-0000-4000-8000-000000000001',
      formLocked: true,
      error: { key: 'diary.mutation.createUncertainNetwork' },
    });

    h.queue.push(() => problem('internal_error', 503));
    await h.machine.submit();
    expect(h.machine.getSnapshot().operationId).toBe('90000000-0000-4000-8000-000000000001');

    h.queue.push(() => result('90000000-0000-4000-8000-000000000001', 'created'));
    await h.machine.submit();
    const [first, second, third] = h.mutations();
    expect(second?.body).toEqual(first?.body);
    expect(third?.body).toEqual(first?.body);
    expect(h.machine.getSnapshot()).toMatchObject({ operationId: null, formLocked: false });
  });

  it('asks for review when a replayed create does not match the stored version', async () => {
    const h = await ready();
    fillReading(h.machine);
    const id = '90000000-0000-4000-8000-000000000001';
    h.queue.push(() =>
      json({ entryId: id, outcome: 'created', resultingVersion: 1 }, 200, {
        'idempotent-replayed': 'true',
      }),
    );
    h.queue.push(() => json(bpEntry(id, 2)));
    await h.machine.submit();
    expect(h.machine.getSnapshot()).toMatchObject({
      operationId: id,
      createConflict: true,
      error: { key: 'diary.mutation.needsReview' },
    });
  });

  it('reconciles an ID conflict into an edit of the saved reading, keeping the values', async () => {
    const h = await ready();
    fillReading(h.machine, '133');
    h.queue.push(() => problem('entry_id_conflict', 409));
    await h.machine.submit();
    const id = h.machine.getSnapshot().operationId;
    expect(h.machine.getSnapshot()).toMatchObject({ createConflict: true, formLocked: true });

    h.queue.push(() => json(bpEntry(id ?? '')));
    await h.machine.checkSavedReading();
    expect(h.machine.getSnapshot().reconciliation).toMatchObject({ kind: 'saved' });

    h.machine.editReconciledReading();
    expect(h.machine.getSnapshot()).toMatchObject({
      editing: { id },
      operationId: null,
      createConflict: false,
      formLocked: false,
      form: { systolicMmhg: '133' },
      success: { key: 'diary.mutation.reconciledEdit' },
    });
  });

  it('releases an unavailable reconciliation for a new reading', async () => {
    const h = await ready();
    fillReading(h.machine);
    h.queue.push(networkDown);
    await h.machine.submit();
    h.queue.push(() => problem('not_found', 404));
    await h.machine.checkSavedReading();
    expect(h.machine.getSnapshot().reconciliation).toEqual({ kind: 'unavailable' });
    h.machine.startNewReading();
    expect(h.machine.getSnapshot()).toMatchObject({
      operationId: null,
      formLocked: false,
      success: { key: 'diary.mutation.reconciledNew' },
    });
  });

  it('preserves an edit on a version conflict and loads the current version on request', async () => {
    const h = await ready();
    await h.machine.beginEdit(bpEntry(SAVED_ID));
    h.machine.updateForm('systolicMmhg', '140');
    h.queue.push(() =>
      json(
        {
          code: 'version_conflict',
          message: 'changed',
          current: bpEntry(SAVED_ID, 2, 150),
          deleted: false,
          currentVersion: 2,
        },
        409,
      ),
    );
    await h.machine.submit();
    expect(h.machine.getSnapshot()).toMatchObject({
      conflictCurrent: { version: 2 },
      updatePending: false,
      form: { systolicMmhg: '140' },
      error: { key: 'diary.mutation.updateConflict' },
    });

    await h.machine.loadCurrentVersion();
    expect(h.confirms).toHaveLength(0);
    expect(h.machine.getSnapshot()).toMatchObject({
      editing: { version: 2 },
      conflictCurrent: null,
      form: { systolicMmhg: '150' },
    });
  });

  it('locks an uncertain update, refuses cancelling and retries the identical envelope', async () => {
    const h = await ready();
    await h.machine.beginEdit(bpEntry(SAVED_ID));
    h.machine.updateForm('systolicMmhg', '141');
    h.queue.push(networkDown);
    await h.machine.submit();
    expect(h.machine.getSnapshot()).toMatchObject({
      updatePending: true,
      formLocked: true,
      error: { key: 'diary.mutation.updateUncertain' },
    });
    expect(await h.machine.cancelEdit()).toBe(false);

    h.queue.push(() => result(SAVED_ID, 'updated', 2));
    await h.machine.submit();
    const [first, retry] = h.mutations();
    expect(retry?.body).toEqual(first?.body);
    expect(retry?.method).toBe('PUT');
    expect(h.machine.getSnapshot()).toMatchObject({
      updatePending: false,
      editing: null,
      notice: { message: { key: 'diary.mutation.updated' } },
    });
  });

  it('confirms a storage-boundary value once per set of values', async () => {
    const h = await ready();
    fillReading(h.machine, '999');
    h.answers.push(false);
    await h.machine.submit();
    expect(h.confirms).toEqual([{ kind: 'storage-boundary' }]);
    expect(h.mutations()).toHaveLength(0);

    h.queue.push(networkDown, () => result('90000000-0000-4000-8000-000000000001', 'created'));
    await h.machine.submit();
    await h.machine.submit();
    expect(h.confirms).toHaveLength(2);
    expect(h.mutations()).toHaveLength(2);
  });

  it('confirms a storage-boundary value whatever its spelling', async () => {
    for (const value of [' 999', '0999', '1 ', '01']) {
      const h = await ready();
      fillReading(h.machine, value);
      h.answers.push(false);
      await h.machine.submit();
      expect(h.confirms).toEqual([{ kind: 'storage-boundary' }]);
      expect(h.mutations()).toHaveLength(0);
    }
  });

  it('asks before an edit replaces a dirty draft and keeps it when declined', async () => {
    const h = await ready();
    await h.machine.beginEdit(bpEntry(SAVED_ID));
    expect(h.confirms).toHaveLength(0);
    await h.machine.cancelEdit();

    fillReading(h.machine, '125');
    h.answers.push(false);
    await h.machine.beginEdit(bpEntry(OTHER_ID));
    expect(h.confirms).toEqual([{ kind: 'discard', reason: 'edit', editing: null }]);
    expect(h.machine.getSnapshot()).toMatchObject({ editing: null, form: { systolicMmhg: '125' } });

    await h.machine.beginEdit(bpEntry(OTHER_ID));
    expect(h.machine.getSnapshot()).toMatchObject({
      editing: { id: OTHER_ID },
      form: { systolicMmhg: '120' },
      sheetOpen: true,
    });
  });

  it('deletes after confirmation and retries an uncertain delete with the same envelope', async () => {
    const h = await ready();
    h.answers.push(false);
    expect(await h.machine.deleteEntry(bpEntry(SAVED_ID))).toBe(false);
    expect(h.mutations()).toHaveLength(0);

    h.queue.push(networkDown);
    expect(await h.machine.deleteEntry(bpEntry(SAVED_ID))).toBe(false);
    expect(h.machine.getSnapshot().notice?.message.key).toBe('diary.mutation.deleteUncertain');
    h.queue.push(() => result(SAVED_ID, 'deleted', 2));
    expect(await h.machine.deleteEntry(bpEntry(SAVED_ID))).toBe(true);
    const [first, retry] = h.mutations();
    expect(retry?.body).toEqual(first?.body);
    expect(h.machine.getSnapshot()).toMatchObject({
      saving: false,
      notice: { tone: 'success', message: { key: 'diary.mutation.deleted' } },
    });
  });

  it('offers the current version after a delete conflict and protects an unrelated draft', async () => {
    const h = await ready();
    h.queue.push(() =>
      json(
        {
          code: 'version_conflict',
          message: 'changed',
          current: bpEntry(SAVED_ID, 3),
          deleted: false,
          currentVersion: 3,
        },
        409,
      ),
    );
    expect(await h.machine.deleteEntry(bpEntry(SAVED_ID))).toBe(false);
    expect(h.machine.getSnapshot().notice).toEqual({
      tone: 'error',
      message: { key: 'diary.mutation.deleteConflict' },
      offerCurrentVersion: true,
    });

    fillReading(h.machine);
    h.answers.push(false);
    await h.machine.loadCurrentVersion();
    expect(h.confirms.at(-1)).toEqual({ kind: 'discard', reason: 'load-current', editing: null });
    expect(h.machine.getSnapshot().editing).toBeNull();
  });

  it('never shows a failed first page as an empty list', async () => {
    const h = await ready();
    h.listed.push(bpEntry(SAVED_ID));
    await h.machine.loadEntries();
    expect(h.machine.getSnapshot().entries).toHaveLength(1);

    h.control.failList = true;
    h.machine.setEnvironment(TIME_ZONE, TIME_ZONE, {
      fromDate: '2026-03-02',
      throughDate: '2026-03-02',
    });
    await h.machine.loadEntries();
    expect(h.machine.getSnapshot()).toMatchObject({
      entries: [],
      loadingEntries: false,
      historyError: {
        message: { key: 'diary.history.unreachable' },
        sessionExpired: false,
      },
    });
  });
});

describe('diary machine: settings, device and original time zones', () => {
  const SETTINGS_ZONE = 'Asia/Tokyo';
  const DEVICE_ZONE = 'America/New_York';

  async function split(deviceZone: string | null = DEVICE_ZONE) {
    const h = harness();
    h.machine.setEnvironment(SETTINGS_ZONE, deviceZone, RANGE);
    h.machine.fillDefaultTime();
    await h.machine.initializeTracker();
    return h;
  }

  it('records a new entry in the device zone and lists history in the settings zone', async () => {
    const h = await split();
    expect(h.machine.getSnapshot().form.measuredAtLocal).toBe('2026-03-01T04:30:00');
    fillReading(h.machine);
    h.queue.push(() => result('90000000-0000-4000-8000-000000000001', 'created'));
    await h.machine.submit();
    expect(h.mutations()[0]?.body?.payload).toMatchObject({
      measurementTime: { measuredAtLocal: '2026-03-01T04:30:00', timeZone: DEVICE_ZONE },
    });
    const list = new URL(h.calls.at(-1)?.url ?? '', 'https://ownhealth.test');
    expect(list.searchParams.get('timeZone')).toBe(SETTINGS_ZONE);
  });

  it('corrects an existing entry in its original zone, not the device or settings zone', async () => {
    const h = await split();
    await h.machine.beginEdit(bpEntry(SAVED_ID));
    expect(h.machine.getSnapshot().form.measuredAtLocal).toBe('2026-03-01T09:00:00');
    h.machine.setEditingTime(true);
    h.machine.updateForm('measuredAtLocal', '2026-03-01T09:15:00');
    h.queue.push(() => result(SAVED_ID, 'updated', 2));
    await h.machine.submit();
    expect(h.mutations()[0]?.body).toMatchObject({
      operation: 'update',
      payload: { measurementTime: { measuredAtLocal: '2026-03-01T09:15:00', timeZone: TIME_ZONE } },
    });
  });

  it('needs the device zone for a new entry but not for a correction', async () => {
    const h = await split(null);
    expect(h.machine.getSnapshot().form.measuredAtLocal).toBe('');
    fillReading(h.machine);
    await h.machine.submit();
    expect(h.mutations()).toHaveLength(0);

    await h.machine.beginEdit(bpEntry(SAVED_ID));
    h.machine.updateForm('systolicMmhg', '125');
    h.queue.push(() => result(SAVED_ID, 'updated', 2));
    await h.machine.submit();
    const update = h.mutations()[0]?.body;
    expect(update).toMatchObject({ operation: 'update', entityId: SAVED_ID });
    expect(update?.payload).not.toHaveProperty('measurementTime');
  });
});

const COUNT_TRACKER = '10000000-0000-4000-8000-000000000002';
const DURATION_TRACKER = '10000000-0000-4000-8000-000000000003';
const COUNT_ENTRY = '30000000-0000-4000-8000-000000000001';

const countTracker: GenericTracker = {
  ...bpTracker,
  id: COUNT_TRACKER,
  kind: 'count',
  builtinKey: 'cigarettes',
  name: 'Synthetic count',
};
const durationTracker: GenericTracker = {
  ...bpTracker,
  id: DURATION_TRACKER,
  kind: 'duration',
  builtinKey: null,
  name: 'Synthetic duration',
};

function countEntry(id: string, count = 2, version = 1): GenericEntry {
  return {
    ...bpEntry(id, version),
    trackerId: COUNT_TRACKER,
    data: { kind: 'count', schemaVersion: 1, values: { count } },
  };
}

interface CountForm extends DraftForm {
  readonly count: string;
  readonly note: string;
}

// Distinct text proves the machine never falls back to blood-pressure wording.
const FAKE_MESSAGES = Object.fromEntries(
  Object.keys(BLOOD_PRESSURE_MESSAGES).map((key) => [key, `fake ${key}`]),
) as unknown as KindMessages;

function countPayload(form: CountForm) {
  return { kind: 'count', schemaVersion: 1, values: { count: Number(form.count) } };
}

/** A fake kind adapter: not a shipped tracker, only a second shape for the machine. */
const countAdapter: KindAdapter<CountForm> = {
  kind: 'count',
  messages: FAKE_MESSAGES,
  emptyForm: () => ({ measuredAtLocal: '', count: '', note: '' }),
  formForEntry: (entry, timeZone, _locale) => ({
    measuredAtLocal: formatLocalDateTime(entry.occurredAt, timeZone),
    count: entry.data.kind === 'count' ? String(entry.data.values.count) : '',
    note: entry.note ?? '',
  }),
  isDirty: (form, editing, _editingTime, timeZone) => {
    const saved = editing && timeZone ? countAdapter.formForEntry(editing, timeZone, 'en') : null;
    return form.count !== (saved?.count ?? '') || form.note !== (saved?.note ?? '');
  },
  boundarySignature: () => null,
  resetsBoundaryConfirmation: () => false,
  createMutation: (form, entityId, mutationId, timeZone) =>
    /^\d+$/.test(form.count)
      ? EntryMutationSchema.parse({
          mutationId,
          entityId,
          operation: 'create',
          baseVersion: null,
          payload: {
            data: countPayload(form),
            measurementTime: { measuredAtLocal: form.measuredAtLocal, timeZone },
            note: form.note || null,
          },
        })
      : null,
  updateMutation: (form, editing, _editingTime, _timeZone, measurementSessionId, mutationId) =>
    /^\d+$/.test(form.count)
      ? EntryMutationSchema.parse({
          mutationId,
          entityId: editing.id,
          operation: 'update',
          baseVersion: editing.version,
          payload: { data: countPayload(form), note: form.note || null, measurementSessionId },
        })
      : null,
};

const MIXED_OPTIONS: DiaryOptions = {
  adapters: { blood_pressure: bloodPressureAdapter, count: countAdapter },
  defaultTracker: { kind: 'blood_pressure', builtinKey: 'blood_pressure' },
};
const COUNT_ONLY_OPTIONS: DiaryOptions = {
  adapters: { count: countAdapter },
  defaultTracker: { kind: 'count', builtinKey: 'cigarettes' },
};

describe('diary machine: kind adapters', () => {
  it('drives the draft, payload and text through the selected kind adapter', async () => {
    const h = await ready([bpTracker, countTracker], COUNT_ONLY_OPTIONS);
    expect(h.machine.getSnapshot()).toMatchObject({
      selectedTrackerId: COUNT_TRACKER,
      form: { count: '', note: '', measuredAtLocal: '2026-03-01T10:30:00' },
    });

    h.machine.updateForm('count', 'x');
    await h.machine.submit();
    expect(h.machine.getSnapshot().error?.key).toBe('fake invalidValues');

    h.machine.updateForm('count', '3');
    h.queue.push(() => result(h.mutations()[0]?.body?.entityId ?? '', 'created'));
    await h.machine.submit();
    expect(h.mutations()[0]).toMatchObject({
      url: `/api/v1/trackers/${COUNT_TRACKER}/entries`,
      body: { payload: { data: { kind: 'count', values: { count: 3 } } } },
    });
    expect(h.machine.getSnapshot()).toMatchObject({
      notice: { message: { key: 'fake saved' } },
      form: { count: '' },
    });
  });

  it('keeps the directory, including other kinds, and lists all trackers by default', async () => {
    const h = await ready([bpTracker, countTracker, durationTracker], MIXED_OPTIONS);
    h.listed.push(bpEntry(SAVED_ID), countEntry(COUNT_ENTRY));
    await h.machine.loadEntries();
    expect(h.machine.getSnapshot().trackers).toHaveLength(3);
    expect(h.machine.getSnapshot().entries.map((entry) => entry.id)).toEqual([
      SAVED_ID,
      COUNT_ENTRY,
    ]);
  });
});

describe('diary machine: per-envelope locks and the single draft', () => {
  const oneTap = { measuredAtLocal: '2026-03-01T10:30:00', count: '1', note: '' };

  function echo(h: ReturnType<typeof harness>, outcome: string): Responder {
    return () => result(h.mutations().at(-1)?.body?.entityId ?? '', outcome);
  }

  async function uncertainBloodPressureCreate() {
    const h = await ready([bpTracker, countTracker, durationTracker], MIXED_OPTIONS);
    fillReading(h.machine, '131');
    h.queue.push(networkDown);
    await h.machine.submit();
    expect(h.machine.getSnapshot()).toMatchObject({ formLocked: true });
    return h;
  }

  it('records and deletes on another tracker while a blood-pressure save is uncertain', async () => {
    const h = await uncertainBloodPressureCreate();
    const pendingId = h.machine.getSnapshot().operationId;

    h.queue.push(echo(h, 'created'));
    expect(await h.machine.recordEntry(COUNT_TRACKER, oneTap)).toMatchObject({
      outcome: 'created',
      message: { key: 'fake saved' },
    });
    h.queue.push(() => result(COUNT_ENTRY, 'deleted', 2));
    expect(await h.machine.deleteEntry(countEntry(COUNT_ENTRY))).toBe(true);
    expect(h.machine.getSnapshot()).toMatchObject({
      operationId: pendingId,
      formLocked: true,
      form: { systolicMmhg: '131' },
      notice: { message: { key: 'fake deleted' } },
    });

    h.queue.push(() => result(pendingId ?? '', 'created'));
    await h.machine.submit();
    const posts = h.mutations().filter((call) => call.url.includes(BP_TRACKER));
    expect(posts).toHaveLength(2);
    expect(posts[1]?.body).toEqual(posts[0]?.body);
    expect(h.machine.getSnapshot().operationId).toBeNull();
  });

  it('runs another tracker’s create while a blood-pressure request is still in flight', async () => {
    const h = await ready([bpTracker, countTracker], MIXED_OPTIONS);
    fillReading(h.machine);
    let finishBloodPressure = () => {};
    h.queue.push(() => {
      const answer = result(h.mutations().at(-1)?.body?.entityId ?? '', 'created');
      return new Promise<Response>((resolve) => {
        finishBloodPressure = () => resolve(answer);
      });
    });
    const bloodPressureSave = h.machine.submit();
    expect(h.machine.getSnapshot()).toMatchObject({ saving: true, formLocked: true });

    h.queue.push(echo(h, 'created'));
    expect((await h.machine.recordEntry(COUNT_TRACKER, oneTap)).outcome).toBe('created');
    expect(h.machine.getSnapshot().saving).toBe(true);

    finishBloodPressure();
    await bloodPressureSave;
    expect(h.machine.getSnapshot()).toMatchObject({
      saving: false,
      notice: { message: { key: 'diary.mutation.saved' } },
    });
  });

  it('locks only the entry whose envelope is uncertain', async () => {
    const h = await ready([bpTracker, countTracker], MIXED_OPTIONS);
    await h.machine.beginEdit(bpEntry(SAVED_ID));
    h.machine.updateForm('systolicMmhg', '142');
    h.queue.push(networkDown);
    await h.machine.submit();
    const sent = h.mutations().length;

    expect(await h.machine.deleteEntry(bpEntry(SAVED_ID))).toBe(false);
    expect(h.mutations()).toHaveLength(sent);
    expect(h.machine.getSnapshot().notice?.message.key).toBe('diary.mutation.locked');

    h.queue.push(() => result(OTHER_ID, 'deleted', 2));
    expect(await h.machine.deleteEntry(bpEntry(OTHER_ID))).toBe(true);
    expect(h.machine.getSnapshot().updatePending).toBe(true);
  });

  it('retries an uncertain draft-free create with the identical envelope', async () => {
    const h = await ready([bpTracker, countTracker], MIXED_OPTIONS);
    h.queue.push(networkDown);
    const first = await h.machine.recordEntry(COUNT_TRACKER, oneTap);
    expect(first).toMatchObject({
      outcome: 'uncertain',
      message: { key: 'fake createUncertainNetwork' },
    });

    h.queue.push(() => problem('internal_error', 503));
    const changed = { ...oneTap, count: '9' };
    expect(
      (await h.machine.recordEntry(COUNT_TRACKER, changed, first.entityId ?? '')).outcome,
    ).toBe('uncertain');
    h.queue.push(echo(h, 'created'));
    expect(
      (await h.machine.recordEntry(COUNT_TRACKER, changed, first.entityId ?? '')).outcome,
    ).toBe('created');
    const [original, ...retries] = h.mutations();
    expect(retries).toHaveLength(2);
    for (const retry of retries) expect(retry.body).toEqual(original?.body);
  });

  it('switches tracker only through the discard confirmation', async () => {
    const h = await ready([bpTracker, countTracker, durationTracker], MIXED_OPTIONS);
    h.listed.push(bpEntry(SAVED_ID), countEntry(COUNT_ENTRY));
    await h.machine.loadEntries();
    fillReading(h.machine, '127');

    h.answers.push(false);
    expect(await h.machine.selectTracker(COUNT_TRACKER)).toBe(false);
    expect(h.confirms).toEqual([{ kind: 'discard', reason: 'switch-tracker', editing: null }]);
    expect(h.machine.getSnapshot()).toMatchObject({
      selectedTrackerId: BP_TRACKER,
      draftTrackerId: BP_TRACKER,
      form: { systolicMmhg: '127' },
    });

    expect(await h.machine.selectTracker(COUNT_TRACKER)).toBe(true);
    const state = h.machine.getSnapshot();
    expect(state).toMatchObject({
      selectedTrackerId: COUNT_TRACKER,
      draftTrackerId: COUNT_TRACKER,
      form: { count: '', measuredAtLocal: '2026-03-01T10:30:00' },
    });
    expect(state.entries.map((entry) => entry.id)).toEqual([SAVED_ID, COUNT_ENTRY]);

    expect(await h.machine.selectTracker(BP_TRACKER)).toBe(true);
    expect(h.confirms).toHaveLength(2);
    expect(await h.machine.selectTracker(DURATION_TRACKER)).toBe(false);
  });

  it('keeps an uncertain draft on its tracker without asking', async () => {
    const h = await uncertainBloodPressureCreate();
    expect(await h.machine.selectTracker(COUNT_TRACKER)).toBe(false);
    await h.machine.beginEdit(countEntry(COUNT_ENTRY));
    expect(h.confirms).toHaveLength(0);
    expect(h.machine.getSnapshot()).toMatchObject({
      draftTrackerId: BP_TRACKER,
      editing: null,
      form: { systolicMmhg: '131' },
    });
  });

  it('edits another tracker’s entry in the single draft after the discard confirmation', async () => {
    const h = await ready([bpTracker, countTracker], MIXED_OPTIONS);
    fillReading(h.machine);
    await h.machine.beginEdit(countEntry(COUNT_ENTRY, 4));
    expect(h.confirms).toEqual([{ kind: 'discard', reason: 'edit', editing: null }]);
    expect(h.machine.getSnapshot()).toMatchObject({
      selectedTrackerId: BP_TRACKER,
      draftTrackerId: COUNT_TRACKER,
      form: { count: '4' },
    });

    h.machine.updateForm('count', '5');
    h.queue.push(() => result(COUNT_ENTRY, 'updated', 2));
    await h.machine.submit();
    expect(h.mutations()[0]).toMatchObject({
      method: 'PUT',
      url: `/api/v1/trackers/${COUNT_TRACKER}/entries/${COUNT_ENTRY}`,
      body: { baseVersion: 1, payload: { data: { kind: 'count', values: { count: 5 } } } },
    });
    expect(h.machine.getSnapshot().notice?.message.key).toBe('fake updated');
  });
});

describe('diary machine: a language change with a draft', () => {
  const WEIGHT_TRACKER = '10000000-0000-4000-8000-000000000004';
  const WEIGHT_ENTRY = '30000000-0000-4000-8000-000000000004';
  const weightTracker: GenericTracker = {
    ...bpTracker,
    id: WEIGHT_TRACKER,
    kind: 'numeric',
    builtinKey: 'weight',
    name: null,
    unit: 'kg',
  };

  async function weightHarness() {
    const adapter = {
      ...numericAdapter,
      createMutation: vi.fn((...args: Parameters<typeof numericAdapter.createMutation>) =>
        numericAdapter.createMutation(...args),
      ),
      updateMutation: vi.fn((...args: Parameters<typeof numericAdapter.updateMutation>) =>
        numericAdapter.updateMutation(...args),
      ),
    };
    const options: DiaryOptions = {
      adapters: { numeric: adapter },
      defaultTracker: { kind: 'numeric', builtinKey: 'weight' },
    };
    return { adapter, h: await ready([weightTracker], options) };
  }

  it('rewrites the draft in the new language and saves what was typed', async () => {
    const { h } = await weightHarness();
    h.machine.updateForm('value', '72.5');
    h.control.locale = 'de';
    h.machine.relocalize('de');
    expect(h.machine.getSnapshot()).toMatchObject({ formLocale: 'de', form: { value: '72,5' } });

    h.queue.push(() => result(h.mutations()[0]?.body?.entityId ?? '', 'created'));
    await h.machine.submit();
    expect(h.mutations()).toHaveLength(1);
    expect(h.mutations()[0]?.body?.payload).toMatchObject({
      data: { kind: 'numeric', values: { value: '72.5' } },
    });
    expect(h.machine.getSnapshot().notice?.tone).toBe('success');
  });

  it('retries an uncertain create after the switch with the identical envelope', async () => {
    const { adapter, h } = await weightHarness();
    h.machine.updateForm('value', '72.5');
    h.queue.push(networkDown);
    await h.machine.submit();
    expect(h.machine.getSnapshot().formLocked).toBe(true);
    expect(adapter.createMutation).toHaveBeenCalledTimes(1);

    h.control.locale = 'de';
    h.machine.relocalize('de');
    h.queue.push(() => result(h.mutations()[0]?.body?.entityId ?? '', 'created'));
    await h.machine.submit();
    const [first, retry] = h.mutations();
    expect(retry?.body).toEqual(first?.body);
    expect(first?.body?.payload).toMatchObject({ data: { values: { value: '72.5' } } });
    // The retained envelope is resent; the draft is not parsed again.
    expect(adapter.createMutation).toHaveBeenCalledTimes(1);
    expect(h.machine.getSnapshot().operationId).toBeNull();
  });

  it('retries an uncertain correction after the switch with the identical envelope', async () => {
    const { adapter, h } = await weightHarness();
    const entry: GenericEntry = {
      ...bpEntry(WEIGHT_ENTRY),
      trackerId: WEIGHT_TRACKER,
      data: { kind: 'numeric', schemaVersion: 1, values: { value: '72.5' } },
    };
    await h.machine.beginEdit(entry);
    expect(h.machine.getSnapshot().form).toMatchObject({ value: '72.5' });
    h.machine.updateForm('value', '72.60');
    h.queue.push(networkDown);
    await h.machine.submit();
    expect(h.machine.getSnapshot().updatePending).toBe(true);

    h.control.locale = 'de';
    h.machine.relocalize('de');
    expect(h.machine.getSnapshot().form).toMatchObject({ value: '72,60' });
    h.queue.push(() => result(WEIGHT_ENTRY, 'updated', 2));
    await h.machine.submit();
    const [first, retry] = h.mutations();
    expect(retry?.body).toEqual(first?.body);
    expect(first?.body?.payload).toMatchObject({ data: { values: { value: '72.6' } } });
    expect(adapter.updateMutation).toHaveBeenCalledTimes(1);
    expect(h.machine.getSnapshot().updatePending).toBe(false);
  });
});
