import { usePackageVersion } from '../lib/package-version';

export function PackageVersion() {
  const version = usePackageVersion();

  if (!version) {
    return null;
  }

  return <span>v{version}</span>;
}
