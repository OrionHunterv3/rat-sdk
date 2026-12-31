// On Android, Chrome can't see wallets, so Solana Mobile's adapter opens the wallet's app instead.
import { createDefaultAuthorizationCache, createDefaultChainSelector, registerMwa } from "@solana-mobile/wallet-standard-mobile";
export const start = notFound => registerMwa({
  appIdentity: { name: "Rat Run", uri: location.origin, icon: "logo.svg" },
  authorizationCache: createDefaultAuthorizationCache(), chains: ["solana:mainnet"], chainSelector: createDefaultChainSelector(), onWalletNotFound: notFound,
});
