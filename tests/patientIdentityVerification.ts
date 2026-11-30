import http from 'http';
import { createMritidhristiApp } from '../server.ts';
import { createOfflineFallbackBootstrap } from '../src/offline/fallbackData.ts';

interface VerificationResult {
  id: number;
  testName: string;
  category: string;
  passed: boolean;
  notes: string;
}

const results: VerificationResult[] = [];

function recordTest(id: number, testName: string, category: string, passed: boolean, notes: string) {
  results.push({ id, testName, category, passed, notes });
  const badge = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`[${badge}] #${id}: ${testName} [${category}]`);
  if (!passed) {
    console.error(`      -> Failure reason: ${notes}`);
  }
}

async function runPatientIdentityTests() {
  console.log('\n================================================================');
  console.log('   MITRA DRISHTI — PATIENT IDENTITY & ISOLATION REGRESSION SUITE');
  console.log('================================================================\n');

  process.env.MRITIDHRISTI_TEST = 'true';
  const app = await createMritidhristiApp({ skipFrontend: true });
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`Test Server bound to ${baseUrl}\n`);

  try {
    // -------------------------------------------------------------
    // Test 1: Authenticate as Shwetha via demo-session
    // -------------------------------------------------------------
    const shwethaDemoRes = await fetch(`${baseUrl}/api/auth/demo-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'patient' }),
    });
    const shwethaDemoData = await shwethaDemoRes.json();
    const shwethaToken = shwethaDemoData.token as string;

    const t1Passed =
      shwethaDemoRes.status === 200 &&
      shwethaDemoData.user?.name === 'Shwetha V' &&
      shwethaDemoData.user?.patientId === 'pat-1' &&
      shwethaDemoData.user?.role === 'patient';
    recordTest(
      1,
      'Demo session authentication returns Shwetha V with patientId pat-1',
      'AUTHENTICATION',
      t1Passed,
      `Status: ${shwethaDemoRes.status}, User: ${JSON.stringify(shwethaDemoData.user)}`
    );

    // -------------------------------------------------------------
    // Test 2: Authenticate as Shwetha via Email / Password Login (both domain spellings)
    // -------------------------------------------------------------
    const shwethaLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'shwetha@mritidhristi.demo', password: 'DemoPassword123!' }),
    });
    const shwethaLoginData = await shwethaLoginRes.json();

    const shwethaAltLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'shwetha@mritidhrishti.demo', password: 'DemoPassword123!' }),
    });
    const shwethaAltData = await shwethaAltLoginRes.json();

    const t2Passed =
      shwethaLoginRes.status === 200 &&
      shwethaLoginData.user?.name === 'Shwetha V' &&
      shwethaLoginData.user?.patientId === 'pat-1' &&
      typeof shwethaLoginData.token === 'string' &&
      shwethaAltLoginRes.status === 200 &&
      shwethaAltData.user?.name === 'Shwetha V' &&
      shwethaAltData.user?.patientId === 'pat-1';
    recordTest(
      2,
      'Direct email/password login resolves Shwetha V profile across both spelling variants (mritidhrishti & mritidhristi)',
      'AUTHENTICATION',
      t2Passed,
      `Standard Status: ${shwethaLoginRes.status}, Alt Status: ${shwethaAltLoginRes.status}`
    );

    // -------------------------------------------------------------
    // Test 3: Shwetha /api/bootstrap profile and demographic resolution
    // -------------------------------------------------------------
    const shwethaBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${shwethaToken}` },
    });
    const shwethaBoot = await shwethaBootRes.json();
    const pat1 = shwethaBoot.patients?.[0];

    const t3Passed =
      shwethaBootRes.status === 200 &&
      shwethaBoot.user?.name === 'Shwetha V' &&
      shwethaBoot.user?.patientId === 'pat-1' &&
      shwethaBoot.patients?.length === 1 &&
      pat1?.id === 'pat-1' &&
      pat1?.name === 'Shwetha V' &&
      pat1?.mrn === 'MRD-TN-01042' &&
      pat1?.district === 'Chennai South' &&
      pat1?.villageOrWard === 'Adyar Urban PHC Ward 173';
    recordTest(
      3,
      'Bootstrap payload loads Shwetha V (pat-1) demographics and Adyar Urban PHC Ward 173 address',
      'BOOTSTRAP_IDENTITY',
      t3Passed,
      `Patients count: ${shwethaBoot.patients?.length}, Profile: ${JSON.stringify(pat1)}`
    );

    // -------------------------------------------------------------
    // Test 4: Patient isolation — Ramu S record NOT leaked to Shwetha
    // -------------------------------------------------------------
    const ramuInShwetha = shwethaBoot.patients?.some((p: any) => p.name.includes('Ramu'));
    const crossTenantAssessments = shwethaBoot.assessments?.some((a: any) => a.patientId !== 'pat-1');
    const crossTenantScreenings = shwethaBoot.screenings?.some((s: any) => s.patientId !== 'pat-1');
    const t4Passed = !ramuInShwetha && !crossTenantAssessments && !crossTenantScreenings;
    recordTest(
      4,
      'Patient isolation: Ramu S and foreign clinical records are withheld from Shwetha payload',
      'PATIENT_ISOLATION',
      t4Passed,
      `Ramu in cohort: ${ramuInShwetha}, Cross assessments: ${crossTenantAssessments}, Cross screenings: ${crossTenantScreenings}`
    );

    // -------------------------------------------------------------
    // Test 5: Clinical records ownership — All clinical records belong to pat-1
    // -------------------------------------------------------------
    const allAssessmentsMatch = (shwethaBoot.assessments || []).every((a: any) => a.patientId === 'pat-1');
    const allScreeningsMatch = (shwethaBoot.screenings || []).every((s: any) => s.patientId === 'pat-1');
    const allProgrammesMatch = (shwethaBoot.programmes || []).every((p: any) => p.patientId === 'pat-1');
    const allHabitsMatch = (shwethaBoot.habitLogs || []).every((h: any) => h.patientId === 'pat-1');
    const t5Passed = allAssessmentsMatch && allScreeningsMatch && allProgrammesMatch && allHabitsMatch;
    recordTest(
      5,
      'PREVENT assessments, DETECT screenings, and programmes strictly belong to pat-1',
      'RECORD_OWNERSHIP',
      t5Passed,
      `Assessments: ${shwethaBoot.assessments?.length}, Screenings: ${shwethaBoot.screenings?.length}, Habits: ${shwethaBoot.habitLogs?.length}`
    );

    // -------------------------------------------------------------
    // Test 6: Dynamic non-Shwetha patient registration (No universal hardcoding)
    // -------------------------------------------------------------
    const newPatientEmail = `anand.kumar.${Date.now()}@mritidhristi.local`;
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Anand Kumar',
        email: newPatientEmail,
        password: 'ValidPassword123!',
        role: 'patient',
        language: 'en',
      }),
    });
    const regData = await regRes.json();
    const anandToken = regData.token as string;
    const anandPatientId = regData.user?.patientId;

    const anandBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${anandToken}` },
    });
    const anandBoot = await anandBootRes.json();
    const anandPat = anandBoot.patients?.[0];

    const t6Passed =
      regRes.status === 201 &&
      anandBootRes.status === 200 &&
      anandBoot.user?.name === 'Anand Kumar' &&
      anandBoot.user?.patientId === anandPatientId &&
      anandPatientId !== 'pat-1' &&
      anandPat?.name === 'Anand Kumar' &&
      anandPat?.id === anandPatientId &&
      anandBoot.assessments?.length === 0; // Anand has no assessments yet, not Shwetha's!
    recordTest(
      6,
      'Non-Shwetha patient (Anand Kumar) receives their own isolated profile, NOT hardcoded to Shwetha',
      'MULTI_TENANT_INTEGRITY',
      t6Passed,
      `Registered ID: ${anandPatientId}, Bootstrap patient: ${JSON.stringify(anandPat)}`
    );

    // -------------------------------------------------------------
    // Test 7: Doctor cohort visibility — Doctor can view both Shwetha and Ramu
    // -------------------------------------------------------------
    const docDemoRes = await fetch(`${baseUrl}/api/auth/demo-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'doctor' }),
    });
    const docData = await docDemoRes.json();
    const docToken = docData.token as string;

    const docBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${docToken}` },
    });
    const docBoot = await docBootRes.json();

    const hasShwethaInCohort = docBoot.patients?.some((p: any) => p.id === 'pat-1' && p.name === 'Shwetha V');
    const hasRamuInCohort = docBoot.patients?.some((p: any) => p.name.includes('Ramu'));
    const t7Passed =
      docBootRes.status === 200 &&
      docBoot.patients?.length >= 2 &&
      hasShwethaInCohort &&
      hasRamuInCohort;
    recordTest(
      7,
      'Doctor cohort includes both Shwetha V and Ramu S demo records (preserving demo/testing workflow)',
      'CLINICAL_COHORT',
      t7Passed,
      `Cohort size: ${docBoot.patients?.length}, Shwetha found: ${hasShwethaInCohort}, Ramu found: ${hasRamuInCohort}`
    );

    // -------------------------------------------------------------
    // Test 8: Offline Fallback Data — Patient role resolves Shwetha V at index 0
    // -------------------------------------------------------------
    const offlinePatient = createOfflineFallbackBootstrap('patient');
    const offPat0 = offlinePatient.patients?.[0];
    const offPatMatch = offlinePatient.patients?.find((p: any) => p.id === offlinePatient.user.patientId);

    const t8Passed =
      offlinePatient.user.name === 'Shwetha V' &&
      offlinePatient.user.patientId === 'pat-1' &&
      offPat0?.id === 'pat-1' &&
      offPat0?.name === 'Shwetha V' &&
      offPat0?.villageOrWard === 'Adyar Urban PHC Ward 173' &&
      offPatMatch?.name === 'Shwetha V';
    recordTest(
      8,
      'Offline fallback data resolves Shwetha V (pat-1) at index 0 with Adyar Urban PHC Ward 173',
      'OFFLINE_FALLBACK',
      t8Passed,
      `User: ${offlinePatient.user.name}, Patient[0]: ${offPat0?.name} (${offPat0?.villageOrWard})`
    );

    // -------------------------------------------------------------
    // Test 9: Offline Fallback Data — Doctor role preserves Ramu S demo record
    // -------------------------------------------------------------
    const offlineDoctor = createOfflineFallbackBootstrap('doctor');
    const offDocShwetha = offlineDoctor.patients?.some((p: any) => p.id === 'pat-1');
    const offDocRamu = offlineDoctor.patients?.some((p: any) => p.name.includes('Ramu'));

    const t9Passed =
      offlineDoctor.user.role === 'doctor' &&
      offDocShwetha &&
      offDocRamu;
    recordTest(
      9,
      'Offline fallback doctor workspace preserves both Shwetha and Ramu demo records',
      'OFFLINE_FALLBACK',
      t9Passed,
      `Shwetha present: ${offDocShwetha}, Ramu present: ${offDocRamu}, Total patients: ${offlineDoctor.patients?.length}`
    );

    // -------------------------------------------------------------
    // SUMMARY REPORT
    // -------------------------------------------------------------
    console.log('\n================================================================');
    const passedCount = results.filter((r) => r.passed).length;
    const totalCount = results.length;
    console.log(`PATIENT IDENTITY VERIFICATION: ${passedCount} / ${totalCount} PASSED`);
    console.log('================================================================\n');

    if (passedCount < totalCount) {
      process.exitCode = 1;
    }
  } finally {
    server.close();
  }
}

void runPatientIdentityTests();
