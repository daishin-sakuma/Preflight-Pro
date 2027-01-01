/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Every page is static and all analysis runs in the browser, so the app is
  // exported as plain files (out/). Nothing of Next.js runs on the server at
  // request time — no image optimizer, no route handlers, no middleware — which
  // keeps server-side framework vulnerabilities out of the deployed surface.
  // Response headers (CSP etc.) therefore live in vercel.json, not here.
  output: 'export',
  // `next dev` would otherwise write an AGENTS.md into the project root.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
