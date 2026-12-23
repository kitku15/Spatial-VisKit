import "../index.css";
import ClientRoot from "./ClientRoot";

export const viewport = {
  themeColor: "#d81b60",
};

export const metadata = {
  title: {
    default: "Spatial-VisKit — Spatial Transcriptomics Explorer",
    template: "%s · Spatial-VisKit",
  },
  description:
    "Interactive web explorer for CosMx and Xenium spatial transcriptomics datasets — 2D/3D tissue views, QC, cell-type flows, multiplex gene overlays, DE, GSEA, and cell-cell signaling.",
  icons: {
    icon: "/favicon.svg",
    apple: "/scspatialkit_icon.png",
  },
  openGraph: {
    title: "Spatial-VisKit — Spatial Transcriptomics Explorer",
    description:
      "Bring-your-own-data spatial transcriptomics visualization platform for CosMx, Xenium, and AnnData .zarr stores.",
    type: "website",
    images: [
      {
        url: "/scspatialkit_icon.png",
        width: 512,
        height: 512,
        alt: "Spatial-VisKit preview",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "Spatial-VisKit — Spatial Transcriptomics Explorer",
    description:
      "Interactive spatial transcriptomics visualization for CosMx, Xenium, and AnnData .zarr datasets.",
    images: ["/scspatialkit_icon.png"],
  },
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
