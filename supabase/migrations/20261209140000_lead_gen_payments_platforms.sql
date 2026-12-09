-- Lead Gen: more payment tools, and a Website platforms kind (WordPress,
-- Squarespace, Wix, Shopify...). Platforms are kept apart from software on
-- each result (`platforms`), so nearly every site running WordPress doesn't
-- count as a match.

alter table public.lead_gen_fingerprints drop constraint lead_gen_fingerprints_category_check;
alter table public.lead_gen_fingerprints add constraint lead_gen_fingerprints_category_check
  check (category in ('booking', 'events', 'appointments', 'restaurant', 'crm', 'payments', 'website', 'other'));

alter table public.lead_gen_results add column if not exists platforms text[] not null default '{}';
grant update (platforms) on public.lead_gen_results to authenticated;

insert into public.lead_gen_fingerprints (slug, name, category, patterns, built_in) values
  -- Online payments and checkout. In-store card processors don't show on a
  -- website; these are the ones that do (checkout, pay links, ordering).
  ('stripe', 'Stripe', 'payments', array['js.stripe.com', 'checkout.stripe.com', 'buy.stripe.com'], true),
  ('paypal', 'PayPal', 'payments', array['paypal.com/sdk', 'paypalobjects.com', 'paypal.com/cgi-bin'], true),
  ('braintree', 'Braintree', 'payments', array['braintreegateway.com', 'braintree-api.com'], true),
  ('authorize-net', 'Authorize.net', 'payments', array['authorize.net'], true),
  ('clover', 'Clover (Fiserv)', 'payments', array['clover.com'], true),
  ('fiserv', 'Fiserv / First Data', 'payments', array['firstdata.com', 'fiserv.com'], true),
  ('heartland', 'Heartland / Global Payments', 'payments', array['heartlandportico.com', 'heartlandpaymentsystems.com', 'js.globalpay.com', 'globalpayments.com'], true),
  ('worldpay', 'Worldpay', 'payments', array['worldpay.com'], true),
  ('elavon', 'Elavon (Converge)', 'payments', array['convergepay.com', 'elavon.com'], true),
  ('adyen', 'Adyen', 'payments', array['adyen.com', 'checkoutshopper'], true),
  ('helcim', 'Helcim', 'payments', array['helcim.com'], true),
  ('lightspeed', 'Lightspeed', 'payments', array['lightspeedhq.com', 'lightspeedapp.com'], true),
  ('spoton', 'SpotOn', 'payments', array['spoton.com'], true),
  ('affirm', 'Affirm', 'payments', array['affirm.com'], true),
  ('klarna', 'Klarna', 'payments', array['klarna.com', 'klarnaservices.com'], true),
  ('afterpay', 'Afterpay', 'payments', array['afterpay.com'], true),
  -- Website platforms.
  ('wordpress', 'WordPress', 'website', array['wp-content/', 'wp-includes/'], true),
  ('woocommerce', 'WooCommerce', 'website', array['woocommerce', 'wc-ajax'], true),
  ('squarespace', 'Squarespace', 'website', array['squarespace.com', 'sqspcdn.com'], true),
  ('wix', 'Wix', 'website', array['wixstatic.com', 'parastorage.com', 'wix.com'], true),
  ('shopify', 'Shopify', 'website', array['cdn.shopify.com', 'myshopify.com'], true),
  ('magento', 'Magento (Adobe Commerce)', 'website', array['mage/cookies', 'magento'], true),
  ('bigcommerce', 'BigCommerce', 'website', array['bigcommerce.com'], true),
  ('godaddy', 'GoDaddy Website Builder', 'website', array['wsimg.com', 'godaddysites.com'], true),
  ('weebly', 'Weebly', 'website', array['weebly.com'], true),
  ('webflow', 'Webflow', 'website', array['website-files.com', 'webflow.com'], true),
  ('duda', 'Duda', 'website', array['multiscreensite.com', 'cdn-website.com'], true),
  ('framer', 'Framer', 'website', array['framerusercontent.com'], true),
  ('drupal', 'Drupal', 'website', array['drupal-settings-json', 'drupal.js', '/sites/default/files/'], true),
  ('joomla', 'Joomla', 'website', array['/media/jui/', 'joomla'], true),
  ('ecwid', 'Ecwid', 'website', array['ecwid.com'], true),
  ('prestashop', 'PrestaShop', 'website', array['prestashop'], true)
on conflict (slug) do nothing;

notify pgrst, 'reload schema';
