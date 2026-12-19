# 🇾🇪 ClimaMedix Yemen ISP Bypass & Reverse Proxy Architecture

> **Live Status:** ACTIVE ✅  
> **Production URL:** `https://climamedix.org` & `https://www.climamedix.org`  
> **Gateway Server:** Oracle Cloud Infrastructure (`151.145.86.9`, Jerusalem Region)  
> **Upstream Origin:** Cloudflare Pages (`climamedix.pages.dev`)

---

## Quick Summary for Frontend & PWA Developers

If you are developing features for `climamedix-pwa`, here is what you need to know about how the production domain is hosted:

1. **Continuous Deployment is Unchanged:**
   - Push code to GitHub as normal.
   - Cloudflare Pages builds your commit automatically to `climamedix.pages.dev`.
   - The production domain (`climamedix.org`) automatically pulls the updated bundle from Cloudflare Pages origin on demand.
   - **You do NOT need to SSH into any server or manually deploy files.**

2. **Why the Domain Points to an Oracle VPS:**
   - Yemen's state ISPs (YemenNet, Sabafon, YOU) block Cloudflare's shared Anycast CDN IPs.
   - To make ClimaMedix accessible inside Yemen without requiring users to install VPNs or Cloudflare WARP, `climamedix.org` points to an Oracle Cloud VPS gateway running an Nginx Reverse Proxy with an automated Let's Encrypt Wildcard SSL.
   - The VPS fetches and caches the bundle from `climamedix.pages.dev` and serves it to users.

3. **External Services Are Direct (Not Proxied):**
   - **Supabase Auth & Database:** Connects directly from client browsers to AWS (`*.supabase.co`).
   - **Cloudflare R2 Media/Videos:** Streams directly from `pub-*.r2.dev`.
   - **Google OAuth:** Redirects dynamically to `window.location.origin` (`https://climamedix.org`).

4. **Detailed Server Architecture Documentation:**
   - Full operational runbook, Nginx configurations, and troubleshooting commands are documented in:
     `c:\Users\CLICK\Documents\yahya-server\docs\CLIMAMEDIX_YEMEN_BYPASS_ARCHITECTURE.md`
