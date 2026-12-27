# Zepp store text, Slovak (sk-SK)

[../tools/store_kit.py](../tools/store_kit.py) makes one plain text file from each part below. The rules for a change are in [README.md](./README.md).

## App name

HA Menu

## Profile

Menu vášho Home Assistanta na hodinkách. Upravíte ho v Home Assistante, ovládate ho na zápästí.

## Details

HA Menu prináša menu z Home Assistanta na hodinky Amazfit.

Skúste ho bez nastavenia: otvorte aplikáciu a ťuknite na "Vyskúšať demo". Ukážka zobrazí vzorovú domácnosť a nič neodosiela.

Na hodinkách:
- Domovská obrazovka s až 3 stavovými čipmi a vašimi položkami.
- 8 typov položiek: akcia, prepínač, info s históriou za 6 h, skupina, roleta či brána, úroveň, výber a aplikácia.
- Karta skratiek s 3 dlaždicami.
- Potvrdenie a PIN pre dvere, zámky a alarm. Kontroluje ich Home Assistant, nie hodinky.

Potrebujete:
- Home Assistant 2026.11 alebo novší s bezplatnou integráciou "HA Menu" z Marketplace (HACS).
- Telefón s aplikáciou Zepp, s prístupom k vášmu Home Assistantu.

Nastavenie:
1. V Home Assistante otvorte Nastavenia, Marketplace. Vyhľadajte "HA Menu", nainštalujte ho a reštartujte.
2. Otvorte Nastavenia, Zariadenia a služby, Pridať integráciu. Zvoľte "HA Menu".
3. Na stránke "HA Menu", karta Settings, zvoľte "Make a watch token".
4. V aplikácii Zepp otvorte nastavenia HA Menu. Zadajte adresu Home Assistanta a token.
5. Vytvorte si menu na stránke "HA Menu".

Menu zostáva vo vašom Home Assistante. Aplikácia komunikuje iba s vaším serverom. Bez účtu, analytiky a reklám.

Otestované na T-Rex 3 Pro (48 mm). Nainštaluje sa aj na ďalšie hodinky Amazfit s rovnakou obrazovkou.

Návod a podpora: https://github.com/mcsdodo/zepp-ha-menu

HA Menu je nezávislý projekt. Nevytvoril ho ani neschválil Home Assistant, Open Home Foundation ani Nabu Casa a nie je s nimi prepojený.

## New in 1.2.0

Nová stránka nastavení v aplikácii Zepp.
- Riadok hore ukáže, či nastavenie funguje.
- Pri každej chybe testu je návod, ako ju opraviť.
- Nové tlačidlo odstráni token z telefónu.
