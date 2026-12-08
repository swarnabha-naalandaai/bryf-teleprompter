/** The experimental controls are available only on the dedicated beta page. */
export function isBetaPath(pathname: string): boolean {
  return pathname === '/beta' || pathname === '/beta/' || pathname === '/beta/index.html'
}
