import { ModuleRegistry } from "ag-grid-community";
import { AllEnterpriseModule, LicenseManager } from "ag-grid-enterprise";

let isSetUp = false;

/**
 * Registers AG Grid modules once per page load and applies the licence key when present.
 * Without a key AG Grid Enterprise runs in trial mode (watermark + console notice): fine for development,
 * not for handing to users (docs/OPEN-QUESTIONS.md #1). Step 6 narrows AllEnterpriseModule to the modules used.
 */
export function ensureAgGridSetup(): void {
  if (isSetUp) return;
  ModuleRegistry.registerModules([AllEnterpriseModule]);
  const licenseKey = process.env.NEXT_PUBLIC_AG_GRID_LICENSE_KEY;
  if (licenseKey) LicenseManager.setLicenseKey(licenseKey);
  isSetUp = true;
}
