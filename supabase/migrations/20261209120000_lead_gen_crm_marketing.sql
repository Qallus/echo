-- Lead Gen: more CRM, marketing, chat and call-tracking tools for the
-- Software library. Traces are the script, form and widget domains each
-- tool puts on a customer's website.
insert into public.lead_gen_fingerprints (slug, name, category, patterns, built_in) values
  -- CRM
  ('salesforce', 'Salesforce', 'crm', array['webto.salesforce.com', 'force.com', 'salesforceliveagent.com', 'salesforce-sites.com'], true),
  ('pardot', 'Salesforce Account Engagement (Pardot)', 'crm', array['pardot.com', 'pi.pardot'], true),
  ('zoho', 'Zoho CRM', 'crm', array['crm.zoho', 'salesiq.zoho', 'zohopublic.com', 'zohocdn.com'], true),
  ('pipedrive', 'Pipedrive', 'crm', array['pipedrive.com', 'pipedriveassets.com'], true),
  ('dynamics', 'Microsoft Dynamics 365', 'crm', array['crm.dynamics.com', 'd365mktg', 'dynamics.com/'], true),
  ('freshworks', 'Freshsales (Freshworks)', 'crm', array['freshsales.io', 'myfreshworks.com', 'freshworks.com', 'freshchat.com'], true),
  ('keap', 'Keap (Infusionsoft)', 'crm', array['infusionsoft.com', 'keap.app', 'keap.com'], true),
  ('gohighlevel', 'GoHighLevel', 'crm', array['leadconnectorhq.com', 'msgsndr.com', 'gohighlevel.com'], true),
  ('monday', 'monday CRM', 'crm', array['forms.monday.com', 'monday.com/'], true),
  ('insightly', 'Insightly', 'crm', array['insightly.com', 'insightly.services'], true),
  ('nutshell', 'Nutshell', 'crm', array['nutshell.com'], true),
  ('ontraport', 'Ontraport', 'crm', array['ontraport.com', 'ontraport.net'], true),
  ('thryv', 'Thryv', 'crm', array['thryv.com'], true),
  -- Email and marketing automation
  ('marketo', 'Adobe Marketo', 'crm', array['munchkin.marketo.net', 'marketo.com', 'mktoweb.com'], true),
  ('activecampaign', 'ActiveCampaign', 'crm', array['activehosted.com', 'trackcmp.net', 'activecampaign.com'], true),
  ('mailchimp', 'Mailchimp', 'crm', array['list-manage.com', 'chimpstatic.com', 'mailchimp.com'], true),
  ('constant-contact', 'Constant Contact', 'crm', array['ctctcdn.com', 'constantcontact.com', 'constantcontactpages.com'], true),
  ('klaviyo', 'Klaviyo', 'crm', array['klaviyo.com'], true),
  ('brevo', 'Brevo (Sendinblue)', 'crm', array['sibforms.com', 'sendinblue.com', 'brevo.com'], true),
  ('convertkit', 'Kit (ConvertKit)', 'crm', array['convertkit.com', 'ck.page'], true),
  ('mailerlite', 'MailerLite', 'crm', array['mailerlite.com', 'mlcdn.com'], true),
  ('act-on', 'Act-On', 'crm', array['actonsoftware.com', 'actonservice.com'], true),
  -- Funnels and landing pages
  ('clickfunnels', 'ClickFunnels', 'crm', array['clickfunnels.com', 'myclickfunnels.com'], true),
  ('kartra', 'Kartra', 'crm', array['kartra.com'], true),
  ('leadpages', 'Leadpages', 'crm', array['leadpages.net', 'leadpages.com'], true),
  ('unbounce', 'Unbounce', 'crm', array['unbounce.com', 'ubembed.com'], true),
  -- Chat, reviews and messaging
  ('intercom', 'Intercom', 'crm', array['widget.intercom.io', 'intercomcdn.com'], true),
  ('drift', 'Drift', 'crm', array['js.driftt.com', 'driftt.com'], true),
  ('zendesk', 'Zendesk', 'crm', array['zdassets.com', 'zendesk.com'], true),
  ('livechat', 'LiveChat', 'crm', array['livechatinc.com'], true),
  ('tidio', 'Tidio', 'crm', array['code.tidio.co', 'tidiochat.com'], true),
  ('podium', 'Podium', 'crm', array['connect.podium.com', 'podium.com/'], true),
  ('birdeye', 'Birdeye', 'crm', array['birdeye.com'], true),
  -- Call tracking (businesses already paying for phone tools)
  ('callrail', 'CallRail', 'crm', array['callrail.com'], true),
  ('calltrackingmetrics', 'CallTrackingMetrics', 'crm', array['calltrackingmetrics.com', 'tctm.co'], true)
on conflict (slug) do nothing;
