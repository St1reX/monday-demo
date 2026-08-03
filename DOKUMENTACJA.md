# Dokumentacja projektu `monday-front-back`

Dokumentacja systemu produkcyjno-magazynowego, który kiedyś mieścił pół świata w jednym `server.js`, a dziś ma moduły, Prismę, migracje i zdecydowanie mniej powodów do płaczu przy porannej kawie.

To nie jest spis każdego `if-a`, każdego endpointu i każdego życiowego zakrętu formularza. To mapa najważniejszych miejsc, reguł i zależności, żeby nowa osoba w projekcie nie musiała zaczynać od rytualnego patrzenia w ścianę.

## 1. Czym jest ten system

`monday-front-back` to lokalna aplikacja webowa do ogarniania produkcji, zamówień, braków, magazynu, laserów, produktów, projektów, zgłoszeń, czatu, ogłoszeń i kilku rzeczy, które w normalnym świecie byłyby osobnymi produktami SaaS, ale tutaj dostały wspólny dach.

System działa na:

- Node.js + Express jako backend.
- Socket.IO jako komunikacja realtime.
- Prisma + PostgreSQL jako główna baza danych.
- Statycznym froncie w `public/pages`.
- Warstwie legacy JSON/SQLite tam, gdzie migracja jest celowo etapowa, a nie robiona maczetą.

Główny entrypoint to `server.js`. To już nie jest smok z 20 tysiącami linijek, tylko orkiestrator: składa konfigurację, rejestruje moduły, podpina sockety, startuje serwer i usługi działające w tle.

## 2. Krótka historia pięknej drogi z bagna

Ten projekt przeszedł bardzo konkretną ewolucję:

1. **Etap pradawny: jeden `server.js`, wiele emocji**
   Logika biznesowa, endpointy, baza, statusy, uploady, realtime i prawdopodobnie część sensu życia siedziały w jednym pliku. Około 20k linijek w `server.js` oznaczało, że każda zmiana była trochę jak operacja na otwartym sercu przy włączonym wózku widłowym.

2. **Etap SQLite: działało, ale na słowo honoru**
   SQLite dał prosty start i pozwolił szybko dowozić funkcje. Potem jednak system urósł: więcej użytkowników, więcej danych, więcej realtime, więcej konfliktów, więcej miejsc, gdzie JSON w tabeli mówił: "ja tu tylko tymczasowo".

3. **Etap porządkowania: moduły zamiast wszystkiego naraz**
   Kod został rozbity na `src/modules`: zamówienia, braki, magazyn, produkty, admin, chat, projekty, tickety, druk, działy, uprawnienia, system. Każdy moduł dostał swoje `routes`, `controllers`, `services`, czasem `sockets` i `uploads`.

4. **Etap Prisma/PostgreSQL: dane dostały kręgosłup**
   Pojawił się `prisma/schema.prisma`, migracje i relacyjne modele: `Order`, `OrderItem`, `WarehouseOrder`, `WarehouseOrderItem`, `Product`, `Department`, `WorkflowStatus`, `AppUser`, `Ticket`, `ProjectTask`, `PrintJob` i reszta ekipy. Stary JSON nadal istnieje tam, gdzie pomaga zachować kompatybilność, ale nowe funkcje coraz częściej stoją na relacjach.

5. **Etap obecny: system produkcyjny, nie eksperyment w piwnicy**
   Są uprawnienia, workflow statusów, socketowe broadcasty, archiwizacja, importy, seedery, migratory i guardy chroniące przed przypadkowym wskrzeszaniem archiwalnych braków. Krótko: dalej jest żywy organizm, ale już z układem kostnym, nie kisiel w pudełku.

## 3. Struktura projektu

Najważniejsze katalogi:

- `server.js` - główny składacz aplikacji.
- `src/config` - konfiguracja Expressa, Socket.IO, aliasów stron, katalogów uploadów i broadcastów.
- `src/modules` - moduły domenowe backendu.
- `src/shared` - wspólne helpery, stałe, sockety i storage.
- `prisma` - schemat bazy i migracje PostgreSQL.
- `scripts` - migracje danych, mappery i seedery.
- `public/pages` - statyczne widoki aplikacji.
- `public/components/shared` - współdzielone komponenty frontu, klient socketów i logika zamówień.
- `data` - dane runtime/legacy, logi, uploady lub pliki pomocnicze zależnie od środowiska.
- `src/db - legacy` - warstwa dawnego SQLite/JSON, utrzymywana dla kompatybilności podczas migracji.

## 4. Start aplikacji i konfiguracja

Podstawowe komendy:

```bash
npm install
npm start
npm run dev
```

Skrypty bazodanowe:

```bash
npm run prisma
npm run db:push
npm run db:seed
npm run db:migrate:sqlite
npm run db:map-orders
npm run db:map-braki
npm run db:map-cutting-pallets
```

Najważniejsze zmienne środowiskowe są w `.env`. Typowo potrzebne są:

- `PORT` - port serwera.
- `HOST` - host, pod którym serwer nasłuchuje.
- `SESSION_SECRET` - sekret sesji.
- dane połączenia PostgreSQL zgodne z konfiguracją Prisma.

## 5. Architektura backendu

Backend jest zorganizowany warstwowo:

- **Routes** rejestrują endpointy Expressa.
- **Controllers** tłumaczą HTTP na wywołania serwisów i odpowiedzi.
- **Services** trzymają logikę biznesową.
- **Sockets/Broadcasts** rozsyłają zmiany do klientów.
- **Uploads** konfigurują Multera i katalogi plików.
- **Runtime stores** trzymają dane pomocnicze, które jeszcze nie są pełnoprawnym bytem relacyjnym.

`server.js` tworzy aplikację Express, HTTP server, Socket.IO, połączenie z bazą, store legacy, uploady, broadcasty i po kolei podpina moduły. To dobry znak: entrypoint mówi "co składamy", a szczegóły siedzą w modułach.

## 6. Baza danych

Aktualnym sercem jest Prisma + PostgreSQL. Najważniejsze grupy modeli:

- **Użytkownicy i dostęp**: `AppUser`, `RememberMeToken`, `AppUserSetting`, `AppModule`, `UserDepartmentAccess`, `UserModuleAccess`.
- **Działy i workflow**: `Department`, `WorkflowStatus`, `ProductionScheduleEntry`.
- **Produkty**: `Product`, `ProductStats`, `OrderContractor`.
- **Zamówienia działowe**: `Order`, `OrderItem`.
- **Magazyn**: `WarehouseOrder`, `WarehouseOrderItem`, `Pallet`, `PalletOrderAssignment`.
- **Cięcie**: `CuttingPallet`, `CuttingPalletItem`.
- **Braki**: `BrakiShortage`.
- **Druk**: `PrintClient`, `PrintJob`.
- **Projekty i zadania**: `ProjectCategory`, `ProjectTask`, `ProjectAssignee`, `ProjectComment`, `ProjectActivityLog`, `ProjectTaskRead`.
- **Zgłoszenia**: `Ticket`, `TicketMessage`, `TicketAssignee`.
- **Ogłoszenia**: `Announcement`, `AnnouncementRead`, `AnnouncementComment`, `AnnouncementReaction`.
- **Legacy store**: `OrderStore`, `PalletStore`, `CuttingPalletStore`, `OrdersListStore`, `ArchiveOrdersStore`, `BrakiArchiveOrdersStore`, `TaskStore`, `FileInfo`.

Ważna zasada: system jest w trakcie kontrolowanej migracji z JSON/legacy do relacji. Nie wszystko należy od razu wyrywać z korzeniami. Jeśli dana ścieżka nadal korzysta z `getData`/`saveData`, trzeba sprawdzić, czy ma relacyjny odpowiednik i czy frontend już go używa.

## 7. Moduły

### 7.1. `admin`

Moduł administracyjny obsługuje:

- logowanie, rejestrację, zmianę hasła i avatar użytkownika,
- sesje Express,
- zarządzanie użytkownikami,
- uprawnienia użytkowników do modułów i działów,
- ogłoszenia,
- statystyki,
- monitoring IP/nicków,
- ustawienia użytkownika,
- prostą księgowość.

Najważniejsze reguły:

- Hasła są hashowane przez `bcrypt`.
- Sesja jest współdzielona z Socket.IO, więc realtime wie, kto siedzi po drugiej stronie.
- Część użytkowników ma superdostęp po nazwie użytkownika (`admin`, `juryga`, warianty Adama Kopca).
- Uprawnienia mają poziomy `read`, `write`, `manage`.
- Dostęp może być globalny albo działowy.

### 7.2. `permissions`

To moduł, który mówi: "ładnie, że kliknąłeś, ale czy możesz?".

Odpowiada za:

- guardy przed statycznymi stronami,
- guardy przed endpointami,
- mapowanie starych działów na nowe moduły,
- obsługę dostępów per moduł i per dział.

Najważniejsze reguły:

- Domyślny poziom dostępu to `read`.
- Moduły działowe, takie jak `orders`, `shortages`, `products`, `print-jobs`, `tickets`, `chat`, mogą mieć zakres dla konkretnego działu.
- Bazowo użytkownik dostaje dostęp do `progi` i najważniejszych modułów, żeby system nie zamienił się w klub z zamkniętymi drzwiami od środka.

### 7.3. `departments`

Moduł działów trzyma konfigurację działów i ich statusów.

Odpowiada za:

- listę działów,
- statusy workflow dla działów,
- grafik produkcji,
- powiadomienia działowe.

Najważniejsze reguły:

- Dział ma `slug`, `name`, opcjonalny `shortcut` i flagę aktywności.
- Statusy coraz częściej pochodzą z `WorkflowStatus`, a nie z rozsianych plików konfiguracyjnych.
- Powiadomienia są powiązane z laserem i działami, żeby użytkownik wiedział, że coś czeka, zanim znajdzie to po trzech telefonach.

### 7.4. `statuses`

Mały moduł, duża odpowiedzialność.

Odpowiada za wspólną obsługę `WorkflowStatus`: status ma `scope`, `code`, `label`, kolor, ikonę, kolejność, domyślność, terminalność i opcjonalny dział.

Najważniejsze reguły:

- Statusy nie są już rozsiane jak konfetti po kodzie.
- Ten sam mechanizm obsługuje m.in. zamówienia działowe, pozycje, braki, druk, magazyn i laser.
- `isTerminal` jest ważne przy liczeniu postępu i kończeniu procesów.

### 7.5. `orders`

Moduł zamówień to centrum układu nerwowego produkcji.

Odpowiada za:

- pobieranie i zapisywanie danych zamówień,
- listy zamówień działowych,
- archiwum,
- metadane (`dates`),
- cięcie i palety do cięcia,
- scalanie widoków,
- patchowanie pojedynczych pól,
- zmianę działu zamówienia,
- oznaczanie gotowości do magazynu,
- logowanie zmian.

Najważniejsze reguły:

- Dla hurtu i braków wspólne endpointy przyjmują `department`/`dept`.
- Obsługiwane działy produktowe to `progi`, `blotniki`, `ss`, `opaski`.
- Archiwalne braki są chronione przed przypadkowym powrotem do aktywnej listy.
- Zakończenie braku ustawia status `Gotowe`, zapisuje archiwizację relacyjnie i rozsyła eventy do widoków braków, archiwum oraz lasera.
- Zmiany lecą realtime przez broadcasty, żeby kilka stanowisk nie żyło w równoległych rzeczywistościach.

### 7.6. `warehouse`

Magazyn dostał osobny moduł, bo zasłużył. I dlatego, że inaczej wszystko by eksplodowało.

Odpowiada za:

- zamówienia magazynowe,
- walidację pozycji,
- rozbijanie zamówień na działy,
- palety magazynowe i działowe,
- przypisywanie palet do zamówień,
- dodawanie i zdejmowanie pozycji z palet,
- statusy pozycji i całych zamówień,
- obsługę błędnych pozycji,
- rolki/blachy i stan magazynowy,
- widok lasera.

Najważniejsze reguły:

- SKU są normalizowane i sprawdzane względem bazy produktów.
- Paleta ma wagę bazową: zwykła 25 kg, `Skrzynia` 65 kg, plus produkty i `extraWeight`.
- Status palety jest workflow statusem w scope `pallet`. Obecne kody to `in_progress`, `waiting_for_driver_pickup`, `picked_up_by_driver`, `delivered_by_driver`.
- Pole `ready` przy paletach jest tylko kompatybilnym polem pochodnym. Źródłem prawdy jest `status_id`; każda paleta poza `in_progress` jest traktowana jako ukończona/zablokowana dla edycji.
- Dział na `order.html` może zgłosić kierowcy tylko niepustą paletę. Po zgłoszeniu status przechodzi na `waiting_for_driver_pickup`, a dane palety i pozycje na niej są blokowane.
- Endpointy transportowych wag palet kończą palety statusem `delivered_by_driver`: `POST /api/warehouse-orders/:id/no-pallets/transport-pallets` oraz `POST /api/warehouse-orders/:id/pallets/transport-weights`.
- Pozycje zdjęte z palety po podziale zamówienia mogą trafić w status błędu, żeby nie zniknęły po cichu.
- Błędną pozycję można usunąć, wysłać do działu albo dodać na paletę magazynową.
- Wysłanie błędnej pozycji do działu może utworzyć brakujące zamówienie działowe.
- Magazyn liczy postęp działów i palet, zamiast udawać, że każdy status znaczy to samo.

Small orders note:

- `warehouse_orders.order_type` rozdziela normalne zamowienia `BULK` i male zamowienia `SMALL`.
- Male zamowienia uzywaja paczek `warehouse_order_packages`; pozycje maja nullable `package_id`.
- Niezebrane pozycje malych zamowien trafiaja do `braki_shortages` z `source_warehouse_order_item_id`, a nie do zamowien dzialowych.
- Endpointy paczek: `GET/POST /api/warehouse-orders/:id/packages`, `PATCH/DELETE /api/warehouse-orders/:id/packages/:packageId`, `/items`, `/gls-label`, `/print-label`.

### 7.7. `braki`

Moduł braków obsługuje ręczne i API-owe zgłaszanie brakujących produktów.

Odpowiada za:

- listę braków per dział,
- dodawanie braków ręcznie,
- dodawanie braków przez API,
- batch API,
- patchowanie braków,
- przenoszenie braku między działami,
- archiwizację,
- integrację z drukiem etykiet,
- klucze API i logi wywołań.

Najważniejsze reguły:

- Obsługiwane działy: `progi`, `blotniki`, `ss`, `opaski`.
- Jeśli SKU istnieje w bazie produktów, brak dziedziczy dział, model, wymiar i przypisaną osobę.
- Jeśli SKU nie pozwala ustalić działu, system wpada domyślnie w `progi`, bo lepszy kontrolowany fallback niż zgubiony brak.
- Ilość mniejsza lub niepoprawna staje się `1`.
- Brak po dodaniu może automatycznie utworzyć zlecenie druku.
- Patch statusu przy laserze może oznaczyć moment cięcia (`cutAt`).
- Aktualizacje mają ochronę konfliktów przez timestampy.

### 7.8. `products`

Moduł produktów to katalog SKU i wiedza produkcyjna.

Odpowiada za:

- listę produktów,
- dodawanie, aktualizację i usuwanie produktów,
- zdjęcia produktów,
- miniatury SKU,
- pliki DXF,
- zdjęcia/załączniki produkcyjne,
- kontrahentów,
- przypisania produktów do osób,
- synchronizację produktów z zewnętrznego źródła,
- statystyki produktów.

Najważniejsze reguły:

- SKU jest unikalne w obrębie działu.
- Produkt może mieć wagę, wymiar, zdjęcie, dane produkcyjne i szczegóły źródłowe w JSON.
- Produkt może być przypisany do użytkownika.
- Zdjęcia i DXF-y mają własne uploady i endpointy, więc nie należy robić z jednego katalogu "wszystko.zip".

### 7.9. `chat`

Moduł czatu obsługuje komunikację ludzi, którzy próbują dowiedzieć się, co się właśnie stało z zamówieniem.

Odpowiada za:

- czat ogólny/działowy,
- grupy czatu,
- historię rozmów,
- czat zamówień,
- upload obrazów,
- liczniki nieprzeczytanych,
- pozycje odczytu.

Najważniejsze reguły:

- Socket.IO jest głównym kanałem realtime.
- Czat zamówień jest powiązany z konkretnymi zamówieniami i działami.
- Obrazy idą przez kontrolowany upload, nie przez losowe ścieżki.

### 7.10. `print-jobs`

Moduł druku obsługuje zlecenia dla klientów drukujących.

Odpowiada za:

- klientów druku i ich klucze API,
- kolejkę zleceń,
- claimowanie zleceń przez klienta,
- oznaczanie sukcesu/porażki,
- statusy workflow,
- alerty mailowe,
- szablony maili Handlebars.

Najważniejsze reguły:

- Zlecenie druku należy do działu.
- Klient druku może claimować pracę i potem ją zakończyć albo zgłosić błąd.
- Braki mogą automatycznie tworzyć zlecenia druku.
- Alerty o starych zleceniach mają własny serwis i szablony, więc nie siedzą w kontrolerze jak nieproszeni goście.

### 7.11. `projects`

Moduł projektów to zadania wewnętrzne.

Odpowiada za:

- kategorie projektów,
- zadania,
- statusy i priorytety,
- przypisania użytkowników,
- komentarze z obrazami,
- log aktywności,
- liczniki nieprzeczytanych,
- oznaczanie zadań jako przeczytane.

Najważniejsze reguły:

- Zadanie ma twórcę i może mieć wielu przypisanych użytkowników.
- Komentarze i aktywność są relacyjne.
- Odczyt zadania jest śledzony per użytkownik, dzięki czemu "nie widziałem" ma chociaż bazodanowy kontekst.

### 7.12. `tickets`

Moduł zgłoszeń jest prostszą ścieżką do raportowania problemów.

Odpowiada za:

- tworzenie zgłoszeń,
- wiadomości w zgłoszeniu,
- statusy,
- przypisania,
- zamykanie/usuwanie.

Najważniejsze reguły:

- Ticket ma twórcę, dział, status i wiadomości.
- Statusy są wystawione przez API.
- Zgłoszenia są chronione uprawnieniem `tickets`.

### 7.13. `system`

Moduł systemowy trzyma rzeczy, które nie są domeną produkcji, ale bez nich aplikacja byłaby ślepa.

Odpowiada za:

- `/health`,
- sprawdzanie synchronizacji,
- IP klienta i tożsamość,
- screenshot upload,
- graceful shutdown.

Najważniejsze reguły:

- Przy zamykaniu serwera zapisywane są runtime store'y, m.in. nicki i logi zamówień.
- Healthcheck jest prosty, bo jego zadaniem jest powiedzieć "żyję", a nie pisać epopeję.

## 8. Frontend

Widoki są statyczne i mieszkają w `public/pages`.

Najważniejsze sekcje:

- `public/pages/auth` - logowanie i rejestracja.
- `public/pages/account` - ustawienia konta.
- `public/pages/dzialy/admin` - panel admina.
- `public/pages/dzialy/progi` - widoki produkcyjne działu progi.
- `public/pages/dzialy/magazyn` - widoki magazynu i zamówień magazynowych.
- `public/pages/dzialy/laser` - widok lasera.
- `public/pages/dzialy/projekty` - projekty i zadania.
- `public/pages/dzialy/ogloszenia` - ogłoszenia.
- `public/pages/dzialy/shared` - wspólne widoki działowe.

Wspólne komponenty frontu są w `public/components/shared`, m.in. klient socketów, logika zamówień, integracja czatu zamówień, toasty, nagłówki działów i widget autoryzacji.

## 9. Realtime i broadcasty

Realtime jest jednym z fundamentów projektu.

Używane są:

- Socket.IO server tworzony w `src/config/socket-io.js`.
- Broadcasty domenowe w `src/config/socket-broadcasts.js`.
- Modułowe sockety, np. `orders`, `warehouse`, `tickets`, `projects`, `departments`, `braki`, `admin`.

Najważniejsza zasada: zapis danych i broadcast powinny iść razem. Jeśli zmieniasz status, przenosisz zamówienie, dodajesz brak albo ruszasz paletę, frontend musi dostać event, inaczej użytkownicy zaczną oglądać różne wersje tej samej rzeczywistości.

## 10. Migracje, seedery i mappery

Katalog `scripts` jest warsztatem przejścia ze starego świata do nowego:

- `migrate-sqlite-to-postgres.js` - migracja SQLite do PostgreSQL.
- `map-order-store-to-relations.js` - mapowanie legacy zamówień do relacji.
- `map-braki-order-store-to-shortages.js` - mapowanie braków do `BrakiShortage`.
- `map-cutting-pallet-store-to-relations.js` - mapowanie palet cięcia do relacji.
- `archive-old-order-statuses.js` - porządkowanie starych statusów.
- seedery produktów, wymiarów, działów, kontrahentów i dostępów.

Reguła praktyczna: przed ruszaniem migracji czy mapperów trzeba wiedzieć, czy operujemy na danych źródłowych, relacyjnych, czy hybrydowych. Ten projekt już wyszedł z bagna, nie trzeba go tam wrzucać z powrotem.

## 11. Zasady pracy z kodem

Kilka zasad, które utrzymają projekt w obecnym, cywilizowanym stanie:

- Nową logikę domenową dodawaj do właściwego modułu, nie do `server.js`.
- Endpoint rejestruj w `routes`, walidację HTTP trzymaj w `controller`, decyzje biznesowe w `service`.
- Statusy dodawaj przez `WorkflowStatus`, jeśli pasują do istniejącego mechanizmu.
- Przy zmianach w zamówieniach, brakach, magazynie i projektach pamiętaj o broadcastach.
- Nie usuwaj legacy store'u tylko dlatego, że wygląda staro. Najpierw sprawdź, czy frontend i migracje już go nie potrzebują.
- Uploady trzymaj w dedykowanych modułach.
- Jeśli dodajesz model Prisma, dodaj migrację i sprawdź relacje.
- Jeśli dodajesz dział albo moduł, sprawdź uprawnienia, seedery i widoki.

## 12. Najważniejsze endpointy orientacyjnie

To nie jest pełny katalog API, tylko lista miejsc, od których zwykle zaczyna się szukanie:

- Autoryzacja: `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`, `/api/auth/users`.
- Użytkownicy admina: `/api/admin/users`, `/api/admin/access-options`.
- Zamówienia: `/orders`, `/orders_list`, `/api/patch-order`.
- Braki: `/api/braki-orders`, `/api/braki/add-shortage`, `/api/braki/complete-order`.
- Magazyn: `/api/warehouse-orders`, `/api/warehouse-orders/:id`, `/api/warehouse-orders/:id/pallets`, `/api/warehouse-orders/:id/no-pallets/transport-pallets`, `/api/warehouse-orders/:id/pallets/transport-weights`.
- Magazyn API dla integracji: `/api/monday/warehouse/orders/ready`, `/api/monday/warehouse/orders/:id/details`, `/api/monday/warehouse/orders/:id/claim`, `/api/monday/warehouse/orders/:id/items/status`, `/api/monday/warehouse/orders/:id/pallets/ready`, `/api/monday/warehouse/orders/:id/finish`.
- W paletach pole `manualWeightKg` jest fallbackiem wagi: jeśli jest poprawną liczbą, `summary.totalWeightKg` zwraca tę ręczną wagę; jeśli go nie ma, waga liczy się dynamicznie z wagi bazowej palety, produktów i `extraWeight`.
- Laser: `/api/laser/types`, `/api/laser/orders`, `/api/laser/update-status`, `/api/laser/history`.
- Produkty: `/api/products`, `/api/products/add`, `/api/products/:sku`.
- DXF i zdjęcia: `/upload-dxf-progi`, `/download-dxf-progi/:filename`, `/upload-sku-thumbnail-progi`, `/api/upload-product-photo/progi`.
- Projekty: `/api/projects/tasks`, `/api/projects/categories`, `/api/projects/tasks/:id/comments`.
- Tickety: `/api/tickets`, `/api/tickets/:id/messages`.
- Ogłoszenia: `/api/announcements`, `/api/announcements/unread-count`.
- Druk: `/admin/print-jobs/jobs`, `/api/print/jobs/claim`, `/api/print/jobs/:jobId/complete`.
- System: `/health`, `/client-ip`.

## 13. Aktualny stan ducha projektu

To nadal jest system żywy, produkcyjny i mocno dopasowany do realnego procesu, więc nie będzie wyglądał jak laboratoryjny przykład z tutoriala. Ale droga, którą przeszedł, jest ogromna:

- z jednego gigantycznego pliku do modułów,
- z SQLite do PostgreSQL,
- z płaskiego JSON-a do modeli relacyjnych,
- z ręcznie rozsianych statusów do workflow,
- z przypadkowych zależności do usług,
- z "działa, nie dotykać" do "można rozwijać bez modlitwy".

Największa wartość obecnej architektury polega na tym, że projekt można dalej porządkować etapami. Nie trzeba już wywracać stołu, żeby dodać funkcję. Można wejść w konkretny moduł, znaleźć serwis, dopisać regułę, puścić broadcast i wyjść bez kurzu na ubraniu.

I to jest naprawdę piękna droga: od 20k linijek w `server.js` i SQLite, które dzielnie trzymało wszystko na plecach, do systemu z domenami, migracjami, uprawnieniami, realtimem i relacyjną bazą. Projekt przeszedł z trybu "jakoś to będzie" do trybu "wiemy, gdzie co mieszka". A to w świecie produkcyjnych aplikacji jest już małe zwycięstwo cywilizacji.
