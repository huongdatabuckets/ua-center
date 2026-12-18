import { IBM_Plex_Sans } from "next/font/google";

/** Table font (Cost Center uses IBM Plex Sans for AG Grid). Exposed as --font-ibm-plex-sans. */
export const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext", "vietnamese"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});
