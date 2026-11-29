# Plan: samma design i händelseflödet som i resten av appen

**Status:** Fas 1, 2 och 3 är byggda (29 november 2026). En avvikelse: beskedet du öppnade fick en tunn
grå ram i stället för ljusgrå bakgrund, eftersom sidan redan är ljusgrå.

Händelseflödet byggdes om enligt `handelseflode-granskning.md`. Funktionen är klar, men några nya delar
följer inte originaldesignen i `docs/design/fastighetsradar-design-reference.pdf`. Den här planen samlar
avvikelserna och vad de ska bli i stället. Inget nytt ska byggas. Det som redan finns ska bara få rätt utseende.

## Originalets regler

Det här kännetecknar originaldesignen. Allt nytt ska följa samma regler.

1. **Svart betyder "gör något" eller "vald".** Exempel: "Kvittera", "Lägg till fastighet" och den valda
   gruppen i "Alla fastigheter · Innerstad · Förort & Kust".
2. **Status visas med mjuka färger.** Exempel: rosa och persika rutor, ljusa märken som "Demo", "Varning"
   och "Kritisk", och det gamla persikafärgade "Uppdaterad".
3. **Märken är helt runda i ändarna.** De har liten text och mjuk bakgrund.
4. **Blått används sparsamt.** Det finns bara i små textlänkar, som "Visa fastigheter", och i den ram som
   syns när man använder tangentbordet.
5. **Fastighetsnamn i ett kort är grå text, inte en blå länk.** Namnet strecksätts först när man håller
   musen över det.

## Det som avviker i dag

- **Tidigare besked på händelsesidan:** beskedet du öppnade får en blå ram och ett blått märke. Det är det
  blå kortet som inte passar.
- **"Oläst" på korten:** ett fyrkantigt, mörkblått märke, i stället för ett runt och mjukt som "Demo".
- **Ändringen, till exempel "Förlängd":** en svart ruta som liknar Kvittera-knappen, fast den inte går att
  trycka på.
- **"Nytt besked" på händelsesidan:** en stor svart list högst upp.
- **"Alla / Att kvittera / Ändrat sedan sist" på Larm:** lösa knappar med blå siffror. På mobilen bryts de
  till två rader.
- **Fastighetsnamnet på korten:** en blå understruken länk, i stället för grå text som förut.
- **Kort som väntar på kvittering på Larm:** de rosa och persikafärgade korten flyter ihop till ett block.
  På mobilen går färgen ut i kanten.
- **Raden med källa och tid:** en ny rad kan börja med en ensam punkt, till exempel "· Kommande".

Det här rör inte funktionen. Läsning, kvittering, versioner och demon fungerar som i dag.

## Fas 1: det som syns mest

- Ta bort den blå ramen och det blå märket i "Tidigare besked". Ge beskedet du öppnade ljusgrå bakgrund
  och ett mjukt grått märke "Beskedet du öppnade".
- Gör "Oläst" till ett runt, mjukt märke med liten text. Det ska vara lika stort som "Demo" och i en ljus
  blågrå ton.
- Visa ändringen som fet text följd av förklaringen, utan svart ruta. Det gäller både korten och rubriken på
  händelsesidan.
- Byt den svarta listen "Nytt besked" mot en mjuk persikafärgad list. Knappen "Visa senaste beskedet" blir
  svart, eftersom den är något man gör.

**Godkänt när:** inget nytt kort, märke eller list är blått eller svart utan att vara en knapp eller ett val,
på dator och mobil.

## Fas 2: listan på Larm

- Gör om "Alla / Att kvittera / Ändrat sedan sist" till samma knapprad som grupperna på Översikt. Siffrorna
  blir grå och raden ska få plats på en rad på mobilen. Om den inte får plats rullar den i sidled.
- Fastighetsnamnet i korten blir grå text igen. Det är fortfarande klickbart och strecksätts vid musen.
- Kort som väntar på kvittering får rundade hörn och lite luft emellan, som på Översikt. På mobilen får de
  marginal inuti, så att färgen inte går ut i kanten.
- Raden med källa, besked och fas bryts snyggt, utan en ensam punkt först på en ny rad.

**Godkänt när:** Larm på dator och mobil ser ut som designreferensens sidor 22 och 32, med de nya
uppgifterna tillagda och utan nya färger eller former.

## Fas 3: tangentbordsramen i hela appen (valfri)

Ramen som visar var man är när man använder tangentbordet har i dag tre olika färger i appen: blå, mörkblå
och svart. Den syns aldrig när man klickar med musen eller trycker på mobilen. Den här fasen ger hela appen en
och samma ram, mörk och tunn, så att den passar originalet. Ramen behövs för kunder som använder tangentbordet
och ska finnas kvar.

**Godkänt när:** samma ram syns på alla knappar, länkar och kort när man använder tangentbordet.

## Så kontrolleras det

- Jämför Översikt, Larm och en händelsesida på dator (1440 × 920) och mobil (390 × 844) med designreferensen.
- Kör demons nästa besked på en händelsesida och kontrollera listen "Nytt besked" och "Tidigare besked".
- Kör `npx vitest run`, `npx eslint .` och `npm run typecheck`.
- Visa på localhost och vänta på ägarens ja innan något sparas eller läggs ut.
