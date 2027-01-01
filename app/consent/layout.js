// The browser tab's title (the page itself is a client component); translated with the form.
export const metadata = {
  title: 'Consent form | Vanta',
  // A private link (it carries the client's token): keep it out of search engines.
  robots: { index: false, follow: false },
};

export default function ConsentLayout({ children }) {
  return children;
}
