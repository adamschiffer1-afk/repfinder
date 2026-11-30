import WorkerLogin from '@/components/WorkerLogin';

export const metadata = {
  title: 'Panel pracownika | RepFinder',
  description: 'Logowanie dla pracowników RepFinder.',
  robots: { index: false, follow: false },
};

export default function WorkerLoginPage() {
  return <WorkerLogin />;
}
