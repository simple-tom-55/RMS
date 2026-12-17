// Fictional, browser-only demo. Exercise the exact same transitions as a real
// workspace so the links, revision snapshots and run history agree.
import {applyAction, emptyState} from './domain.mjs';
import {sampleAttachments} from './reportSample.mjs';

export const demoUsers = [
  ['John Smith', 'admin'], ['Maya Chen', 'full'], ['Jamie Brooks', 'light'],
  ['Noah Patel', 'full'], ['Elena Ruiz', 'full'], ['Liam Foster', 'full'],
].map(([name, role], i) => ({
  id: 'u' + (i + 1), name, email: name.toLowerCase().replace(' ', '.') + '@example.org',
  role, active: true,
}));

export function seedState(anchor = Date.now(), connected = true) {
  let state = emptyState();
  let projectId, time, spacing;
  function start(hoursAgo, minutesBetween) {
    time = anchor - hoursAgo * 3600000;
    spacing = minutesBetween * 60000;
  }
  function apply(action, user = 1) {
    state = applyAction(state, action, demoUsers[user - 1], demoUsers, new Date(time).toISOString());
    time += spacing;
  }
  function project(prefix, name, description) {
    projectId = prefix;
    apply({type: 'createProject', data: {prefix, name, description}});
  }
  function key(number, marker = '') {
    return projectId + '-' + marker + String(number).padStart(3, '0');
  }
  function req(title, type, status, priority, owner, parent, statement, rationale, attributes) {
    apply({type: 'createRequirement', projectId, data: {
      title, type, status, priority, ownerId: owner ? 'u' + owner : '',
      parentId: parent ? key(parent) : '', statement, rationale,
      ...(attributes && {attributes}),
    }}, owner || 1);
  }
  function test(title, links, owner, attributes, preconditions, ...steps) {
    apply({type: 'createTest', projectId, data: {
      title, preconditions, ownerId: 'u' + owner,
      ...(attributes && {attributes}),
      requirementIds: links.map(n => key(n)),
      steps: steps.map(([action, expected]) => ({action, expected})),
    }}, owner);
  }
  function run(number, result, notes, user = 5, attributes) {
    const testId = key(number, 'T');
    const item = state.tests.find(t => t.id === testId);
    const requirementRevisions = Object.fromEntries(item.requirementIds.map(id =>
      [id, state.requirements.find(r => r.id === id).revision]));
    apply({type: 'run', testId, testRevision: item.revision, requirementRevisions, result, notes, attributes}, user);
  }
  function revise(number, user, changes, isTest = false) {
    const id = key(number, isTest ? 'T' : '');
    const item = (isTest ? state.tests : state.requirements).find(i => i.id === id);
    apply({type: isTest ? 'updateTest' : 'updateRequirement', id, revision: item.revision,
      data: {...item, ...changes}}, user);
  }
  function comment(itemId, user, text) {
    apply({type: 'comment', itemId, text}, user);
  }

  start(24 * 30, 10);
  project('ATL', 'Atlas', 'A solar-powered weather station for long-term environmental monitoring.');
  function attribute(name, kind, choices = []) {
    apply({type: 'saveAttribute', projectId, data: {
      name, kind, options: choices.map(label => ({label})), archived: false,
    }});
    return state.projects.find(p => p.id === projectId).attributes.at(-1);
  }
  const memo = attribute('SharePoint memo', 'url');
  const git = attribute('GitLab reference', 'url');
  const method = attribute('Verification method', 'multi', ['Test', 'Analysis', 'Inspection', 'Demonstration']);
  const system = attribute('Subsystem', 'single', ['Sensing', 'Data storage', 'Power', 'Communications', 'Service interface', 'Diagnostics']);
  const source = attribute('Source reference', 'text');
  const checklist = attribute('Review checklist', 'list');
  // Fictional links illustrate a memo and a file pinned to a specific commit.
  const repository = 'https://gitlab.example.org/atlas/station/-/blob/6e4c8d298f3a06a2d72447f04f84bc4027128b92/';
  function atlas(subsystem, methods, {document, file, reference, checks} = {}) {
    return {
      ...(document && {[memo.id]: 'https://sharepoint.example.org/sites/Atlas/Memos/' + document + '.pdf'}),
      ...(file && {[git.id]: repository + file}),
      [method.id]: methods.map(label => method.options.find(o => o.label === label).id),
      [system.id]: system.options.find(o => o.label === subsystem).id,
      ...(reference && {[source.id]: reference}),
      ...(checks && {[checklist.id]: checks}),
    };
  }
  start(24 * 30 - 6, 360);
  // Atlas Level 1 groups: sampling (1), storage (2), power (3), data
  // exchange (5), field service (8) and measurement quality (12).
  req('Sensor sampling interval and accuracy', 'Performance', 'Draft', 'High', 2, 0,
    'The station shall record a timestamped temperature and humidity sample every 60 seconds.',
    'A uniform time series lets researchers compare readings across stations.',
    atlas('Sensing', ['Test', 'Analysis'], {
      document: 'TM-014', file: 'src/sampling.c', reference: 'TM-014 §2.1 · Sampling cadence',
      checks: ['Confirm the sample interval', 'Compare timestamps with the reference clock'],
    }));
  req('Offline storage and recovery', 'Functional', 'Approved', 'High', 4, 0,
    'The station shall preserve all samples during a network outage of up to 30 days and deliver them when service returns.',
    'Some field sites receive only monthly service visits.',
    atlas('Data storage', ['Test', 'Analysis'], {
      document: 'TM-021', reference: 'TM-021 §3 · Offline retention',
    }));
  req('Field power autonomy', 'Performance', 'In review', 'High', 5, 0,
    'A fully charged station shall operate for at least 14 days at 20 °C without solar input while sampling every minute.',
    'The reserve covers two weeks of shade or heavy cloud cover.',
    atlas('Power', ['Test', 'Analysis'], {
      document: 'TM-027', file: 'docs/power-budget.md', reference: 'TM-027 §4 · Energy reserve',
    }));
  req('Temperature measurement accuracy', 'Performance', 'Approved', 'Medium', 6, 1,
    'Temperature readings shall be within ±0.3 °C of the reference from −10 °C through 40 °C.',
    'Small seasonal changes must be distinguishable from sensor error.',
    atlas('Sensing', ['Test', 'Inspection'], {
      document: 'TM-014', file: 'tests/temperature.c', reference: 'TM-014 §2.2 · Temperature accuracy',
      checks: ['Check the calibration certificate', 'Record the error at each reference temperature'],
    }));
  req('Weather data exchange', 'Interface', 'Approved', 'High', 1, 0,
    'The station shall provide identifiable, timestamped weather readings to the monitoring service and field analysts.',
    'Analysts need to reconcile a downloaded sample with its live telemetry record.',
    atlas('Communications', ['Test', 'Inspection'], {
      file: 'schemas/reading.json', reference: 'ICD-003 §1 · Weather readings',
    }));
  req('Low battery notification', 'Functional', 'In review', 'Medium', 4, 3,
    'The station shall queue one low-battery notification within 60 seconds of charge dropping below 15%.',
    'Operators need time to arrange a battery replacement.',
    atlas('Power', ['Test'], {file: 'src/battery.c'}));
  req('Clock synchronization', 'Performance', 'Approved', 'Medium', 2, 1,
    'While connected, the station clock shall remain within two seconds of UTC.',
    'Neighboring sites are compared by capture time.',
    atlas('Sensing', ['Test'], {document: 'TM-014', file: 'src/clock.c'}));
  req('On-site setup and service', 'Usability', 'Draft', 'Medium', 5, 0,
    'A technician shall be able to inspect, configure and calibrate the station on site without network access.',
    'Service visits often take place outside cellular coverage.',
    atlas('Service interface', ['Demonstration'], {
      reference: 'Field handbook §5 · On-site service',
      checks: ['Disable network access', 'Repeat setup using only the local controls'],
    }));
  req('Humidity measurement accuracy', 'Performance', 'Approved', 'Medium', 6, 1,
    'At 20 °C, relative humidity measurements shall be within three percentage points of the reference between 20% and 90% RH.',
    'This tolerance supports daily moisture trend analysis.',
    atlas('Sensing', ['Test'], {document: 'TM-014', reference: 'TM-014 §2.3 · Humidity accuracy'}));
  req('Data upload on reconnect', 'Functional', 'Approved', 'High', 4, 2,
    'Upon reconnection, the station shall transmit buffered readings in capture order without duplicate records.',
    'The central archive must preserve the local timeline.',
    atlas('Data storage', ['Test'], {document: 'TM-021', file: 'src/upload.c'}));
  req('Unit display preferences', 'Usability', 'Draft', 'Low', 1, 8,
    'The display shall retain the selected Celsius or Fahrenheit setting across restarts.',
    'Each field team uses its local units.',
    atlas('Service interface', ['Demonstration']));
  req('Measurement quality and diagnostics', 'Functional', 'Approved', 'High', 2, 0,
    'The station shall flag faulty measurements and retain the sensor identifier and UTC time of each fault for diagnosis.',
    'An analyst must be able to distinguish a sensor outage from a change in weather.',
    atlas('Diagnostics', ['Test', 'Inspection'], {file: 'src/diagnostics.c'}));
  req('Manual sample capture', 'Functional', 'In review', 'Medium', 5, 1,
    'A manual reading shall be saved within five seconds without changing the scheduled sampling interval.',
    'Technicians need spot checks while comparing a field reference.',
    atlas('Sensing', ['Test'], {file: 'src/sampling.c'}));
  req('CSV data export', 'Interface', 'Approved', 'Medium', 1, 5,
    'A CSV export shall include one row per sample in the selected date range with UTC timestamps and SI units.',
    'Researchers analyze data in multiple spreadsheet tools.',
    atlas('Communications', ['Test'], {reference: 'ICD-003 §4 · CSV export'}));
  req('Battery operation at temperature limits', 'Constraint', 'Approved', 'High', 6, 3,
    'On battery power alone, the station shall collect 60 consecutive one-minute samples at both −20 °C and 50 °C.',
    'Temperature extremes can change the usable battery capacity.',
    atlas('Power', ['Test'], {document: 'TM-027'}));
  req('Invalid sample handling', 'Functional', 'Draft', 'High', 2, 12,
    'The station shall omit invalid readings from the hourly average.',
    'Invalid readings would skew hourly summaries.',
    atlas('Diagnostics', ['Test'], {file: 'src/diagnostics.c'}));
  req('Network retry timing', 'Performance', 'Approved', 'Medium', 4, 2,
    'After a connection loss, the station shall attempt reconnection every 60 seconds with a tolerance of five seconds.',
    'Bounded retries balance radio power and recovery time.',
    atlas('Communications', ['Test'], {file: 'src/upload.c'}));
  req('Storage capacity warning', 'Functional', 'Approved', 'Medium', 4, 2,
    'The station shall display a storage warning at 90% capacity or higher.',
    'The warning prompts operators to collect data before rollover.',
    atlas('Data storage', ['Test']));
  req('Service port labeling', 'Usability', 'Draft', 'Low', 0, 8,
    'The service port label shall remain readable at a distance of 50 cm in daylight.',
    'The service and expansion ports use similar connectors.',
    atlas('Service interface', ['Inspection']));
  req('Configuration recovery', 'Functional', 'Approved', 'High', 5, 8,
    'After an interrupted settings update, the station shall start with the last complete configuration.',
    'A power interruption during setup must not erase site settings.',
    atlas('Data storage', ['Test']));
  req('Telemetry message format', 'Interface', 'Approved', 'Medium', 1, 5,
    'Each UTF-8 JSON message shall include station_id, captured_at, temp_c and rh_pct, with an eight-digit uppercase hexadecimal station ID.',
    'The monitoring service indexes readings by station and time.',
    atlas('Communications', ['Test', 'Inspection'], {
      file: 'schemas/reading.json', reference: 'ICD-003 §2 · Telemetry format',
    }));
  req('Charging temperature limit', 'Safety', 'Approved', 'High', 6, 3,
    'The station shall suspend battery charging when its internal temperature exceeds 55 °C.',
    'The charging controller must respect the thermal limit of the battery.',
    atlas('Power', ['Test'], {document: 'TM-027'}));
  req('Maintenance log retention', 'Constraint', 'In review', 'Low', 5, 12,
    'The station shall retain the most recent 100 maintenance events across restarts.',
    'A local record supports diagnostics at sites with intermittent connectivity.',
    atlas('Diagnostics', ['Test']));
  req('Firmware version display', 'Usability', 'Approved', 'Low', 1, 8,
    'The About screen shall display the running firmware version and build number.',
    'Support staff use this information to reproduce field issues.',
    atlas('Service interface', ['Inspection']));
  req('Local serial download', 'Interface', 'Retired', 'Low', 6, 5,
    'The service port shall support direct sample download over a serial connection.',
    'Superseded by date-range CSV export.');
  req('Ambient display brightness', 'Usability', 'Draft', 'Low', 0, 3,
    'The display shall dim to 20% brightness within 10 seconds of ambient light falling below 30 lux.',
    'Nighttime inspections should preserve the battery reserve.');

  start(24 * 22, 300);
  comment('ATL-001', 3, 'Can we specify the allowed jitter? An exact 60 seconds would fail even a small clock correction.');
  revise(1, 2, {status: 'In review',
    attributes: {[checklist.id]: ['Check that intervals stay between 59 and 61 seconds', 'Compare timestamps with the reference clock']},
    statement: 'The station shall record timestamped temperature and relative humidity measurements every 60 seconds with a tolerance of ±1 second.'});
  comment('ATL-001', 2, 'Added a one-second tolerance. Manual readings are covered separately in ATL-013.');

  // Procedure links belong to the case. Evidence belongs to one execution.
  const sharePoint = 'https://sharepoint.example.org/sites/Atlas/';
  const automated = name => ({
    'ATL-TA001': repository + 'tests/procedures/' + name + '.md',
    'ATL-TA002': 'test_' + name,
  });
  const manual = name => ({'ATL-TA001': sharePoint + 'Procedures/' + name + '.pdf'});
  test('Sampling cadence and clock drift', [1, 7], 5, automated('sampling_cadence'),
    'Connect a station to the network and prepare a UTC reference clock.',
    ['Collect 61 consecutive automatic samples.', 'All 60 intervals between readings are between 59 and 61 seconds.'],
    ['Compare each timestamp to the UTC reference.', 'Every offset is at most two seconds.']);
  test('Offline storage endurance', [2, 18], 4, automated('offline_storage'),
    'Start with an empty archive and disable the network in the station simulator.',
    ['Advance the station clock by 30 days at one sample per minute.', 'All 43,200 records can be retrieved.'],
    ['Continue filling storage to 90%.', 'The storage warning appears.']);
  test('Battery reserve endurance', [3], 6, automated('battery_reserve'), 'Fully charge the station and set the chamber to 20 °C.',
    ['Disable solar input and start one-minute sampling.', 'The station runs on battery alone.'],
    ['Record the time of the last uninterrupted sample.', 'Sampling continues for at least 336 hours.']);
  test('Reference sensor comparison', [4, 9], 6, manual('Reference-sensor-comparison'), 'Use a calibrated temperature and humidity chamber.',
    ['Compare readings at −10, 0, 20 and 40 °C after stabilization.', 'Absolute error is at most 0.3 °C at every point.'],
    ['At 20 °C, compare humidity readings at 20%, 50% and 90% RH.', 'Errors remain within three percentage points.']);
  test('Telemetry schema validation', [5, 21], 1, automated('telemetry_schema'), 'Connect the receiver to a station registered as 4D23ACE9.',
    ['Collect ten telemetry messages and parse each as UTF-8 JSON.', 'All messages contain station_id, captured_at, temp_c and rh_pct.'],
    ['Check station_id against the registry.', 'The value is 4D23ACE9 in every message.']);
  test('Low charge notification', [6], 4, automated('low_charge'), 'Connect the charge simulator and clear pending notifications.',
    ['Lower the reported charge from 16% to 14%.', 'One low-battery notification is queued within 60 seconds.'],
    ['Keep the charge steady for ten minutes.', 'No duplicate notification is queued.']);
  test('Offline technician walkthrough', [8, 11], 5, manual('Offline-technician-walkthrough'), 'Disconnect the network and open the station home screen.',
    ['Apply a +0.2 °C calibration offset.', 'The station displays the new offset without a network connection.'],
    ['Select Fahrenheit and restart the station.', 'The unit remains Fahrenheit and the calibration is retained.']);
  test('Offline queue recovery', [10, 17], 4, automated('queue_recovery'), 'Prepare an empty receiving archive and a station in normal operation.',
    ['Disconnect the network for ten minutes and inspect the retry log.', 'Retry intervals range from 55 to 65 seconds.'],
    ['Reconnect and compare the archive to the station log.', 'Every offline reading appears exactly once in capture order.']);
  test('Sensor failure simulation', [12, 16], 2, automated('sensor_failure'), 'Start with a valid reference stream at 20 °C.',
    ['Simulate two consecutive read errors.', 'A timestamped fault identifies the affected sensor.'],
    ['Finish the hour with valid readings and inspect the summary.', 'The hourly average remains 20 °C.']);
  test('Spot reading during scheduled capture', [1, 13], 5, automated('spot_reading'), 'Configure a one-minute automatic sampling interval.',
    ['Request a manual reading 30 seconds after an automatic sample.', 'The reading is saved within five seconds.'],
    ['Measure the interval to the next automatic sample from the previous automatic sample.', 'The interval is between 59 and 61 seconds.']);
  test('Export a day of samples', [14], 1, automated('sample_export'), 'Load two complete UTC days of one-minute readings.',
    ['Export the second day and check the data rows.', 'There are 1,440 rows with UTC timestamps and SI units, all within the selected day.']);
  test('Operating limits and thermal protection', [15, 22], 6, automated('thermal_limits'), 'Set the station simulator to battery power alone.',
    ['Simulate −20 °C and 50 °C for one hour each.', 'The station collects 60 scheduled readings at each temperature.'],
    ['Enable charging and set the simulated internal temperature to 56 °C.', 'The simulated charging current falls to zero.']);
  test('Interrupted configuration save', [20], 2, automated('interrupted_save'), 'Record the current station configuration in the simulator.',
    ['Interrupt a settings write and restart the simulated station.', 'All settings match the last complete configuration.']);
  test('Service information after restart', [23, 24], 5, null, 'Open a station with 105 numbered maintenance events.',
    ['Restart and review the maintenance log.', 'The log includes events 6 through 105.'],
    ['Open the About screen.', 'The running firmware version and build number match the installed package.']);

  start(24 * 17, 300);
  project('HBR', 'Harbor', 'Water usage reporting for community gardens.');
  req('Daily water use', 'Functional', 'Approved', 'High', 4, 0,
    'The dashboard shall show the water consumed by each garden in liters for the current local day.',
    'Gardeners use the current total to decide whether to water again.');
  req('Meter update interval', 'Performance', 'In review', 'Medium', 1, 1,
    'The dashboard shall include each new reading in the garden total within 15 minutes of receipt.',
    'Gardeners check the dashboard after watering.');
  req('Midnight rollover', 'Functional', 'Approved', 'High', 4, 1,
    'At local midnight, the gateway shall start the next day at zero liters without changing the previous day’s total.',
    'Late watering cycles can span two billing days.');
  req('Monthly usage reports', 'Functional', 'Approved', 'Medium', 5, 0,
    'Coordinators shall be able to download a report of all garden totals for a completed calendar month.',
    'The association reconciles garden-level usage with its monthly water bill.');
  req('CSV report structure', 'Interface', 'Approved', 'Medium', 5, 4,
    'Each CSV report shall contain one row per registered garden with garden ID, year, month and total liters.',
    'The accounting tool imports one record per garden and month.');
  req('Missing meter data', 'Functional', 'Draft', 'Medium', 1, 4,
    'The report shall mark a garden total as incomplete if any daily reading is missing for that garden.',
    'An unreported meter value must remain distinct from zero consumption.');
  test('Daily rollover', [1, 2, 3], 4, null, 'Set the gateway simulator to local time with an empty daily meter log.',
    ['Send 20 L at 23:30.', 'The dashboard shows 20 L by 23:45.'],
    ['Check the dashboard at midnight and send 10 L at 00:01.', 'The new day starts at 0 L and shows 10 L by 00:16. The previous day retains 20 L.']);
  test('Monthly report download', [4, 5], 5, null, 'Load April records for gardens G01 and G02 with totals of 61 L and 84 L.',
    ['Download the April CSV and inspect its contents.', 'The file lists both gardens exactly once with the correct year, month and totals.']);
  run(1, 'Passed', 'Both days matched the reference log. Each update took 3 minutes.', 4);
  run(2, 'Passed', 'Both gardens appeared with the expected totals.', 5);

  project('BLM', 'Bloom', 'Greenhouse ventilation and irrigation controls.');
  req('Greenhouse ventilation', 'Functional', 'Approved', 'High', 5, 0,
    'The controller shall automatically ventilate the greenhouse when the inside temperature exceeds 28 °C.',
    'Ventilation reduces heat stress.');
  req('Vent position indicator', 'Interface', 'In review', 'Medium', 2, 1,
    'The dashboard shall show vent position from 0% to 100% within five seconds of a position change.',
    'Operators confirm movement remotely.');
  req('Scheduled irrigation', 'Functional', 'Approved', 'Medium', 6, 0,
    'The controller shall water each greenhouse zone only during the daily window set by the operator.',
    'Morning schedules avoid peak evaporation.');
  req('Vent opening time', 'Performance', 'Approved', 'High', 5, 1,
    'The vents shall reach the fully open position within 30 seconds of a reading above 28 °C.',
    'Prompt opening limits the peak temperature on sunny mornings.');
  req('Schedule resolution', 'Usability', 'Draft', 'Medium', 6, 3,
    'The schedule editor shall accept start and stop times in five-minute increments for each zone.',
    'Operators stagger zones to maintain water pressure.');
  req('Valve cutoff', 'Performance', 'In review', 'High', 2, 3,
    'The controller shall close each irrigation valve within one second of its scheduled stop time.',
    'The irrigation program must stay within its allocated water budget.');
  test('Vent opening threshold', [1, 2, 4], 5, null, 'Set the simulated greenhouse temperature to 25 °C.',
    ['Increase the temperature to 29 °C.', 'The vents open within 30 seconds.'],
    ['Read the dashboard after the vents reach their limit.', 'The vent position displays 100% within five seconds.']);
  test('Timed irrigation', [3, 5, 6], 6, null, 'Set up a single simulated irrigation zone with the valve closed.',
    ['Save a watering window from 06:05 to 06:20.', 'The editor retains both times.'],
    ['Advance the simulator from 06:00 to 06:25.', 'The valve opens at 06:05, closes by 06:20:01 and stays closed.']);
  run(1, 'Passed', 'Vents opened after 24 seconds. The dashboard updated after 2 seconds.', 5);

  projectId = 'ATL';
  const evidence = (id, link) => ({'ATL-RA001': link, 'ATL-RA002': id});
  const job = id => evidence('gitlab-job-' + id,
    'https://gitlab.example.org/atlas/station/-/jobs/' + id + '/artifacts/file/reports/junit.xml');
  start(24 * 10, 630);
  run(1, 'Passed', '60 intervals recorded with a maximum deviation of 0.4 seconds.', 5, job(8510));
  run(2, 'Passed', 'All 43,200 records retrieved. Warning appeared at 90%.', 4, job(8511));
  run(4, 'Passed', 'Maximum error was 0.2 °C and 2.1 percentage points RH.', 6,
    evidence('LAB-0314', sharePoint + 'Results/LAB-0314-sensor-comparison.pdf'));
  run(5, 'Passed', 'All ten messages accepted by the receiver.', 1, job(8513));
  run(8, 'Failed', 'One buffered reading was duplicated after reconnect.', 4, job(8514));
  run(9, 'Passed', 'Both read errors were excluded. The hourly average was 20 °C.', 2, job(8515));
  run(10, 'Passed', 'Manual reading saved in 2.1 seconds. Automatic interval unchanged.', 5, job(8516));
  run(11, 'Passed', 'Export contained exactly 1,440 data rows.', 1, job(8517));
  run(12, 'Passed', 'Sampling continued at both limits. Charging suspended above 55 °C.', 6,
    evidence('LAB-0315', 's3://rms-example-evidence/atlas/ATL-T012/LAB-0315/'));
  run(13, 'Passed', 'The previous configuration was restored after all five interrupted writes.', 2, job(8519));
  apply({type: 'baseline', projectId, name: 'Field trial 1.0', description: 'Requirements and verification results before the first outdoor trial.'});

  start(24 * 4, 555);
  comment('ATL-010', 3, 'The duplicate appeared only when the connection dropped during an upload. Can we include that case in the procedure?');
  revise(8, 4, {steps: [...state.tests.find(t => t.id === 'ATL-T008').steps,
    {action: 'Interrupt a second upload and reconnect.', expected: 'No duplicate appears after the interruption.'}]}, true);
  run(8, 'Passed', 'No duplicates with either interruption on build 1.4.2.', 4, job(8621));
  comment('ATL-010', 4, 'Added the interruption to ATL-T008. The retry passed on the latest build.');
  revise(16, 2, {status: 'In review',
    statement: 'The station shall exclude invalid readings from hourly averages and report the count of excluded readings.'});
  run(6, 'Blocked', 'Charge simulator unavailable until the next lab session.', 4);
  comment('ATL-016', 3, 'The latest wording adds an exclusion count. Let’s update the expected result in ATL-T009 before the next run.');
  run(3, 'Failed', 'The last sample arrived after 321 hours, 15 hours short of the target.', 6,
    evidence('LAB-0321', 's3://rms-example-evidence/atlas/ATL-T003/LAB-0321/'));
  comment('ATL-003', 6, 'The radio stayed active during the last two nights. I’ll repeat this with the revised sleep profile.');

  start(5, 65);
  revise(1, 2, {status: 'Approved'});
  run(1, 'Passed', 'Intervals ranged from 59.8 to 60.3 seconds. Maximum UTC offset was 0.6 seconds.', 5, job(8642));
  run(10, 'Passed', 'Saved in 1.9 seconds, with the next scheduled sample on time.', 5, job(8643));
  comment('ATL-001', 5, 'Both interval checks passed on revision 3, including manual capture during scheduled sampling.');
  comment('ATL-T003', 3, 'Please attach the observed runtime in the notes for the next trial too.');
  start(0.5, 1);
  apply({type:'saveReport',projectId,data:{
    title:'Battery reserve endurance',
    summary:'The station recorded samples for 321 hours, 15 hours short of the 336-hour minimum. The radio stayed active during the final two nights.',
    environment:'Station fully charged at 20 °C, with solar input disabled. The logger recorded one sample per minute.',
    conclusion:'The station did not meet the two-week reserve required by ATL-003 v1. Repeat the test with the revised radio sleep profile and compare the overnight current logs.',
    runIds:[state.runs.find(r=>r.testId==='ATL-T003').id],
    attachments:sampleAttachments,
  }});
  if (connected) {
    projectId='HBR';
    revise(1,4,{sharedProjectIds:['BLM']});
    projectId='BLM';
    apply({type:'createRequirement',projectId,data:{
      title:'Zone usage update interval',parentId:'BLM-003',type:'Performance',priority:'Medium',
      ownerId:'u6',status:'Draft',derivedFrom:{id:'HBR-002',revision:1},
      statement:'The controller shall update the zone total within five minutes of valve closure.',
      rationale:'An operator checks water usage between consecutive zones.',
    }},6);
    apply({type:'createTest',projectId,data:{
      title:'Irrigation and metering end to end',ownerId:'u6',sharedProjectIds:['HBR'],
      requirementIds:['BLM-003','BLM-006','HBR-001','HBR-002'],
      preconditions:'Connect a Bloom zone to a Harbor meter. Set the garden total to zero.',
      steps:[
        {action:'Schedule 06:05–06:20 and simulate 30 L of flow.',expected:'Flow starts at 06:05 and stops by 06:20:01.'},
        {action:'Open the daily Harbor dashboard at 06:35.',expected:'The garden total for today is 30 L.'},
      ],
    }},6);
    run(3,'Passed','The valve shut after 0.4 s. Harbor displayed 30 L after 90 s.',6);
  }
  return state;
}
