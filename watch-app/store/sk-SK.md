# Zepp store text, Slovak (sk-SK)

[../tools/store_kit.py](../tools/store_kit.py) makes one plain text file from each part below. The rules for a change are in [README.md](./README.md).

## App name

HA Menu

## Profile

Menu vášho Home Assistanta na hodinkách. Upravíte ho v Home Assistante, ovládate ho na zápästí.

## Details

HA Menu prináša menu vašej domácnosti z Home Assistanta na vaše hodinky Amazfit.

Vyskúšajte ho najprv bez nastavenia: otvorte aplikáciu a ťuknite na "Vyskúšať demo". Ukážka zobrazí vzorovú domácnosť a nič neodosiela.

Na hodinkách:
- Domovská obrazovka s až 3 stavovými čipmi a vašimi položkami.
- 8 typov položiek: akcia, prepínač, informácia s históriou za 6 h, skupina, roleta či brána (otvoriť, zastaviť, zatvoriť), úroveň, výber a aplikácia.
- Karta skratiek s 3 dlaždicami.
- Potvrdenie a PIN pre dvere, zámky a alarm. Kontroluje ich Home Assistant, nie hodinky.
- Texty v angličtine a slovenčine.

Potrebujete:
- Home Assistant 2026.11 alebo novší s bezplatnou integráciou "HA Menu" z Marketplace v Home Assistante (HACS).
- Telefón s aplikáciou Zepp, ktorý sa dostane na adresu vášho Home Assistanta.

Nastavenie:
1. V Home Assistante otvorte Nastavenia, Marketplace. Vyhľadajte "HA Menu", nainštalujte ho a reštartujte Home Assistant.
2. Otvorte Nastavenia, Zariadenia a služby, Pridať integráciu. Zvoľte "HA Menu".
3. Na stránke "HA Menu" v Home Assistante, karta Settings, zvoľte "Make a watch token".
4. V aplikácii Zepp otvorte nastavenia HA Menu. Zadajte adresu Home Assistanta a token.
5. Vytvorte si menu na stránke "HA Menu". Hodinky ho zobrazia pri najbližšom obnovení.

Menu zostáva vo vašom Home Assistante. Aplikácia komunikuje iba s vaším vlastným serverom. Nemá účet, analytiku ani reklamy.

Otestované na T-Rex 3 Pro (48 mm). Aplikácia sa nainštaluje aj na ďalšie hodinky Amazfit s rovnakou okrúhlou obrazovkou.

Návod a podpora: https://github.com/mcsdodo/zepp-ha-menu

HA Menu je nezávislý projekt. Nevytvoril ho ani neschválil Home Assistant, Open Home Foundation ani Nabu Casa a nie je s nimi nijako prepojený.

## New in 1.1.0

Prvá verzia v obchode Zepp.
- Vaše menu z Home Assistant na hodinkách: akcie, prepínače, brány a žalúzie, úrovne, výbery, informácie a skupiny.
- Karta skratiek s 3 dlaždicami.
- Potvrdenia a PIN pre dvere, zámky a alarmy.
- Ukážka, ktorá nepotrebuje žiadne nastavenie.
