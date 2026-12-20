/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@mednexa/shared'],
  async rewrites() {
    const apiOrigin = process.env.INTERNAL_API_URL || 'http://127.0.0.1:4000';
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiOrigin}/api/v1/:path*`,
      },
      {
        source: '/api/docs',
        destination: `${apiOrigin}/api/docs`,
      },
      {
        source: '/api/docs/:path*',
        destination: `${apiOrigin}/api/docs/:path*`,
      },
    ];
  },
};

export default nextConfig;
