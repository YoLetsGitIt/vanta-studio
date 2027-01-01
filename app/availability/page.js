import AvailabilityRequestPage from '@/components/AvailabilityRequestPage';

// A private link (it carries the client's token): keep it out of search engines.
export const metadata = { title: 'Send your availability | Vanta', robots: { index: false, follow: false } };

export default function AvailabilityPage() {
  return <AvailabilityRequestPage />;
}
