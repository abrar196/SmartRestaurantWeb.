// Production: the app is served from the same host as the API, or a reverse proxy forwards /api.
// If the API lives on another host, set its full URL here and add this app's origin to the API's Cors:AllowedOrigins.
export const environment = {
  production: true,
  apiBaseUrl: '/api',
};
