import "../index.css";
import ClientRoot from "./ClientRoot";

export const metadata = {
  title: "Spatial Transcriptomics Explorer",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <ClientRoot>{children}</ClientRoot>
      </body>
    </html>
  );
}
