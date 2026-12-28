// CloudFront Function (runtime cloudfront-js-2.0), on "viewer request" of the default behaviour only.
// Every address opens the web app, which has its own "not found" page. The API, the assets and a file in the root
// (favicon.svg) keep their address, so a missing one is an error and never a web page.
function handler(event) {
  var request = event.request;
  if (!/^\/((api|assets)(\/|$)|[^/]+\.[a-z0-9]+$)/.test(request.uri)) request.uri = '/index.html';
  return request;
}
