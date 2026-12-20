export async function onRequest(context) {
  const url = new URL(context.request.url);

  // If request comes from climateaction.site (or a subdomain), 301 redirect to climamedix.org
  const host = url.hostname.toLowerCase();
  if (host === 'climateaction.site' || host.endsWith('.climateaction.site')) {
    url.hostname = 'climamedix.org';
    return Response.redirect(url.toString(), 301);
  }

  // Continue normally for climamedix.org and pages.dev
  return context.next();
}
