import type { SourceMessages } from '@ownhealth/i18n/source-messages';

// Message keys and ICU arguments are checked against the English source catalogue.
declare module 'use-intl' {
  interface AppConfig {
    Messages: SourceMessages;
  }
}
