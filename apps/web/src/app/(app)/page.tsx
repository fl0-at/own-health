import { requireSession } from '@/server/auth/current-session';
import { BloodPressureDiary } from '@/components/blood-pressure-diary';

export const instant = false;

export default async function LandingPage() {
  await requireSession();
  return <BloodPressureDiary />;
}
