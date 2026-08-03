# Dokumentacja projektu `monday-front-back`

`monday-front-back` to lokalna aplikacja webowa wspierająca obsługę procesów produkcyjnych, magazynowych i administracyjnych. System obejmuje między innymi zamówienia, braki, magazyn, lasery, produkty, projekty, zgłoszenia, czat, ogłoszenia oraz moduły administracyjne.

Dokument opisuje główne założenia architektury, strukturę projektu, kluczowe moduły oraz orientacyjne punkty integracji. Nie jest pełnym katalogiem wszystkich endpointów ani szczegółową specyfikacją każdej ścieżki biznesowej.

## 1. Charakterystyka systemu

System działa w oparciu o:

- Node.js i Express jako warstwę backendową.
- Socket.IO jako mechanizm komunikacji w czasie rzeczywistym.
- Prisma i PostgreSQL jako docelową relacyjną warstwę danych.
- Statyczny frontend znajdujący się w katalogu `public/pages`.
- Warstwę legacy opartą o JSON/SQLite tam, gdzie migracja jest prowadzona etapowo.

Głównym punktem startowym aplikacji jest `server.js`. Plik odpowiada za złożenie konfiguracji aplikacji, rejestrację modułów, podłączenie Socket.IO, uruchomienie serwera oraz usług działających w tle.

## 2. Aktualny stan architektury

Projekt został przekształcony z monolitycznego pliku `server.js` w system modułowy. Obecna architektura rozdziela logikę domenową na katalogi w `src/modules`, a dane są stopniowo przenoszone z dawnych struktur JSON/SQLite do modeli relacyjnych Prisma/PostgreSQL.

Najważniejsze kierunki obecnej architektury:

- rozdzielenie logiki domenowej na moduły,
- ograniczenie odpowiedzialności pliku `server.js` do składania aplikacji,
- wykorzystanie relacyjnych modeli dla nowych i migrowanych obszarów,
- utrzymanie kompatybilności z wybranymi elementami legacy,
- centralizacja statusów workflow,
- komunikacja realtime po zmianach istotnych dla użytkowników.

System pozostaje aplikacją produkcyjną dopasowaną do konkretnego procesu operacyjnego. Z tego powodu część obszarów ma charakter hybrydowy i wymaga ostrożnego podejścia przy dalszych zmianach.

## 3. Struktura projektu

Najważniejsze katalogi i pliki:

- `server.js` - główny plik uruchamiający i konfigurujący aplikację.
- `src/config` - konfiguracja Expressa, Socket.IO, aliasów stron, katalogów uploadów oraz broadcastów.
- `src/modules` - moduły domenowe backendu.
- `src/shared` - wspólne helpery, stałe, sockety i warstwa storage.
- `prisma` - schemat bazy danych oraz migracje PostgreSQL.
- `scripts` - migracje danych, mappery, seedery i skrypty utrzymaniowe.
- `public/pages` - statyczne widoki aplikacji.
- `public/components/shared` - współdzielone komponenty frontendu.
- `data` - dane runtime, dane legacy, logi, uploady i pliki pomocnicze zależne od środowiska.
- `src/db - legacy` - dawna warstwa SQLite/JSON utrzymywana na potrzeby kompatybilności i migracji.

## 4. Uruchomienie i konfiguracja

Podstawowe komendy:

```bash
npm install
npm start
npm run dev
```

Skrypty bazodanowe i migracyjne:

```bash
npm run prisma
npm run db:push
npm run db:seed
npm run db:migrate:sqlite
npm run db:map-orders
npm run db:map-braki
npm run db:map-cutting-pallets
```

Najważniejsze zmienne środowiskowe znajdują się w pliku `.env`:

- `PORT` - port serwera.
- `HOST` - host, na którym serwer nasłuchuje.
- `SESSION_SECRET` - sekret sesji.
- dane połączenia PostgreSQL zgodne z konfiguracją Prisma.

Przykład podstawowej konfiguracji:

```env
PORT=3000
HOST=192.168.3.39
SESSION_SECRET=change-me
```

## 5. Architektura backendu

Backend jest zorganizowany warstwowo:

- `routes` rejestrują endpointy Expressa.
- `controllers` odpowiadają za obsługę żądań HTTP i mapowanie ich na operacje serwisów.
- `services` zawierają logikę biznesową.
- `sockets` oraz broadcasty obsługują komunikację realtime.
- `uploads` konfigurują przesyłanie plików i katalogi docelowe.
- runtime store'y przechowują dane pomocnicze lub legacy, które nie zostały jeszcze w pełni przeniesione do relacyjnej bazy danych.

`server.js` tworzy aplikację Express, serwer HTTP, Socket.IO, połączenia z bazą, store'y legacy, uploady i broadcasty, a następnie rejestruje kolejne moduły.

## 6. Baza danych

Docelową warstwą danych jest Prisma + PostgreSQL. System nadal utrzymuje wybrane elementy legacy, ponieważ migracja jest prowadzona etapami.

Główne grupy modeli:

- Użytkownicy i dostęp: `AppUser`, `RememberMeToken`, `AppUserSetting`, `AppModule`, `UserDepartmentAccess`, `UserModuleAccess`.
- Działy i workflow: `Department`, `WorkflowStatus`, `ProductionScheduleEntry`.
- Produkty: `Product`, `ProductStats`, `OrderContractor`.
- Zamówienia działowe: `Order`, `OrderItem`.
- Magazyn: `WarehouseOrder`, `WarehouseOrderItem`, `Pallet`, `PalletOrderAssignment`.
- Cięcie: `CuttingPallet`, `CuttingPalletItem`.
- Braki: `BrakiShortage`.
- Druk: `PrintClient`, `PrintJob`.
- Projekty i zadania: `ProjectCategory`, `ProjectTask`, `ProjectAssignee`, `ProjectComment`, `ProjectActivityLog`, `ProjectTaskRead`.
- Zgłoszenia: `Ticket`, `TicketMessage`, `TicketAssignee`.
- Ogłoszenia: `Announcement`, `AnnouncementRead`, `AnnouncementComment`, `AnnouncementReaction`.
- Legacy store: `OrderStore`, `PalletStore`, `CuttingPalletStore`, `OrdersListStore`, `ArchiveOrdersStore`, `BrakiArchiveOrdersStore`, `TaskStore`, `FileInfo`.

Przy zmianach w obszarach korzystających z `getData` lub `saveData` należy sprawdzić, czy dana ścieżka ma już relacyjny odpowiednik i czy frontend został na niego przełączony.

## 7. Moduły systemu

### 7.1. `admin`

Moduł administracyjny obsługuje:

- logowanie, rejestrację, zmianę hasła i avatar użytkownika,
- sesje Express,
- zarządzanie użytkownikami,
- uprawnienia do modułów i działów,
- ogłoszenia,
- statystyki,
- monitoring IP i nazw użytkowników,
- ustawienia użytkownika,
- prostą księgowość.

Najważniejsze założenia:

- Hasła są hashowane przy użyciu `bcrypt`.
- Sesja jest współdzielona z Socket.IO, dzięki czemu warstwa realtime zna tożsamość użytkownika.
- Uprawnienia występują na poziomach `read`, `write` i `manage`.
- Dostęp może być globalny albo ograniczony do działu.

### 7.2. `permissions`

Moduł odpowiada za kontrolę dostępu do stron statycznych, endpointów, modułów oraz działów.

Zakres odpowiedzialności:

- guardy dla statycznych stron,
- guardy dla endpointów,
- mapowanie dawnych działów na nowe moduły,
- obsługa dostępów per moduł i per dział.

Domyślny poziom dostępu to `read`. Moduły działowe, takie jak `orders`, `shortages`, `products`, `print-jobs`, `tickets` i `chat`, mogą być ograniczane do konkretnego działu.

### 7.3. `departments`

Moduł działów przechowuje konfigurację działów i ich statusów.

Zakres odpowiedzialności:

- lista działów,
- statusy workflow dla działów,
- grafik produkcji,
- powiadomienia działowe.

Dział posiada `slug`, `name`, opcjonalny `shortcut` oraz flagę aktywności. Statusy są coraz częściej pobierane z modelu `WorkflowStatus`.

### 7.4. `statuses`

Moduł obsługuje wspólny mechanizm `WorkflowStatus`. Status posiada między innymi `scope`, `code`, `label`, kolor, ikonę, kolejność, oznaczenie domyślności, oznaczenie terminalności oraz opcjonalny dział.

Mechanizm jest używany między innymi przez zamówienia działowe, pozycje, braki, druk, magazyn i laser. Pole `isTerminal` ma znaczenie przy liczeniu postępu oraz kończeniu procesów.

### 7.5. `orders`

Moduł zamówień obsługuje główne procesy produkcyjne związane z zamówieniami działowymi.

Zakres odpowiedzialności:

- pobieranie i zapisywanie danych zamówień,
- listy zamówień działowych,
- archiwum,
- metadane dat,
- cięcie i palety do cięcia,
- scalanie widoków,
- patchowanie pojedynczych pól,
- zmianę działu zamówienia,
- oznaczanie gotowości do magazynu,
- logowanie zmian.

Najważniejsze założenia:

- Wspólne endpointy dla hurtu i braków przyjmują `department` lub `dept`.
- Obsługiwane działy produktowe to `progi`, `blotniki`, `ss` i `opaski`.
- Archiwalne braki są chronione przed przypadkowym powrotem do aktywnej listy.
- Zakończenie braku ustawia status `Gotowe`, zapisuje archiwizację relacyjnie i rozsyła eventy do powiązanych widoków.
- Istotne zmiany są rozsyłane przez broadcasty realtime.

### 7.6. `warehouse`

Moduł magazynowy obsługuje zamówienia magazynowe, palety, podział na działy i widok lasera.

Zakres odpowiedzialności:

- zamówienia magazynowe,
- walidacja pozycji,
- rozbijanie zamówień na działy,
- palety magazynowe i działowe,
- przypisywanie palet do zamówień,
- dodawanie i zdejmowanie pozycji z palet,
- statusy pozycji i całych zamówień,
- obsługa błędnych pozycji,
- rolki, blachy i stan magazynowy,
- widok lasera.

Najważniejsze założenia:

- SKU są normalizowane i sprawdzane względem bazy produktów.
- Paleta ma wagę bazową: standardowo 25 kg, a dla typu `Skrzynia` 65 kg; do wagi doliczane są produkty oraz `extraWeight`.
- Status palety jest statusem workflow w scope `pallet`.
- Pole `ready` przy paletach pozostaje kompatybilnym polem pochodnym. Źródłem prawdy jest `status_id`.
- Dział może zgłosić kierowcy wyłącznie niepustą paletę.
- Po zgłoszeniu palety dane i pozycje są blokowane do edycji.
- Endpointy transportowych wag palet kończą palety statusem `delivered_by_driver`.
- Błędną pozycję można usunąć, wysłać do działu albo dodać na paletę magazynową.

Obsługa małych zamówień:

- `warehouse_orders.order_type` rozdziela zamówienia standardowe `BULK` i małe zamówienia `SMALL`.
- Małe zamówienia używają paczek `warehouse_order_packages`; pozycje posiadają opcjonalne `package_id`.
- Niezebrane pozycje małych zamówień trafiają do `braki_shortages` z `source_warehouse_order_item_id`.
- Endpointy paczek obejmują `GET/POST /api/warehouse-orders/:id/packages`, `PATCH/DELETE /api/warehouse-orders/:id/packages/:packageId`, `/items`, `/gls-label` i `/print-label`.

### 7.7. `braki`

Moduł braków obsługuje ręczne i API-owe zgłaszanie brakujących produktów.

Zakres odpowiedzialności:

- lista braków per dział,
- dodawanie braków ręcznie,
- dodawanie braków przez API,
- batch API,
- patchowanie braków,
- przenoszenie braku między działami,
- archiwizacja,
- integracja z drukiem etykiet,
- klucze API i logi wywołań.

Najważniejsze założenia:

- Obsługiwane działy to `progi`, `blotniki`, `ss` i `opaski`.
- Jeśli SKU istnieje w bazie produktów, brak dziedziczy dział, model, wymiar i przypisaną osobę.
- Jeśli działu nie da się ustalić na podstawie SKU, stosowany jest kontrolowany fallback.
- Niepoprawna lub mniejsza od 1 ilość jest normalizowana do `1`.
- Brak po dodaniu może automatycznie utworzyć zlecenie druku.
- Patch statusu przy laserze może oznaczać moment cięcia przez `cutAt`.
- Aktualizacje są chronione przed konfliktami przy użyciu timestampów.

### 7.8. `products`

Moduł produktów pełni rolę katalogu SKU i danych produkcyjnych.

Zakres odpowiedzialności:

- lista produktów,
- dodawanie, aktualizacja i usuwanie produktów,
- zdjęcia produktów,
- miniatury SKU,
- pliki DXF,
- zdjęcia i załączniki produkcyjne,
- kontrahenci,
- przypisania produktów do osób,
- synchronizacja produktów z zewnętrznego źródła,
- statystyki produktów.

Najważniejsze założenia:

- SKU jest unikalne w obrębie działu.
- Produkt może posiadać wagę, wymiar, zdjęcie, dane produkcyjne i szczegóły źródłowe w JSON.
- Produkt może być przypisany do użytkownika.
- Zdjęcia, DXF-y i załączniki produkcyjne mają dedykowane uploady i endpointy.

### 7.9. `chat`

Moduł czatu obsługuje komunikację ogólną, działową i powiązaną z zamówieniami.

Zakres odpowiedzialności:

- czat ogólny i działowy,
- grupy czatu,
- historia rozmów,
- czat zamówień,
- upload obrazów,
- liczniki nieprzeczytanych,
- pozycje odczytu.

Socket.IO jest podstawowym kanałem realtime. Czat zamówień jest powiązany z konkretnymi zamówieniami i działami, a upload obrazów odbywa się przez kontrolowane ścieżki.

### 7.10. `print-jobs`

Moduł druku obsługuje zlecenia dla klientów drukujących.

Zakres odpowiedzialności:

- klienci druku i ich klucze API,
- kolejka zleceń,
- claimowanie zleceń przez klienta,
- oznaczanie sukcesu lub błędu,
- statusy workflow,
- alerty mailowe,
- szablony maili Handlebars.

Zlecenie druku należy do działu. Klient druku może pobrać zadanie, zakończyć je albo zgłosić błąd. Braki mogą automatycznie tworzyć zlecenia druku.

### 7.11. `projects`

Moduł projektów obsługuje zadania wewnętrzne.

Zakres odpowiedzialności:

- kategorie projektów,
- zadania,
- statusy i priorytety,
- przypisania użytkowników,
- komentarze z obrazami,
- log aktywności,
- liczniki nieprzeczytanych,
- oznaczanie zadań jako przeczytane.

Zadanie ma twórcę i może mieć wielu przypisanych użytkowników. Komentarze oraz aktywność są zapisywane relacyjnie, a odczyt zadania jest śledzony per użytkownik.

### 7.12. `tickets`

Moduł zgłoszeń obsługuje prostą ścieżkę raportowania problemów.

Zakres odpowiedzialności:

- tworzenie zgłoszeń,
- wiadomości w zgłoszeniu,
- statusy,
- przypisania,
- zamykanie i usuwanie zgłoszeń.

Zgłoszenie posiada twórcę, dział, status i powiązane wiadomości. Dostęp do zgłoszeń jest chroniony uprawnieniem `tickets`.

### 7.13. `system`

Moduł systemowy obejmuje funkcje techniczne niezwiązane bezpośrednio z domeną produkcji.

Zakres odpowiedzialności:

- `/health`,
- sprawdzanie synchronizacji,
- IP klienta i tożsamość użytkownika,
- upload screenshotów,
- graceful shutdown.

Podczas zamykania serwera zapisywane są runtime store'y, między innymi nazwy użytkowników i logi zamówień.

## 8. Frontend

Widoki aplikacji są statyczne i znajdują się w `public/pages`.

Najważniejsze sekcje:

- `public/pages/auth` - logowanie i rejestracja.
- `public/pages/account` - ustawienia konta.
- `public/pages/dzialy/admin` - panel administracyjny.
- `public/pages/dzialy/progi` - widoki produkcyjne działu progi.
- `public/pages/dzialy/magazyn` - widoki magazynu i zamówień magazynowych.
- `public/pages/dzialy/laser` - widok lasera.
- `public/pages/dzialy/projekty` - projekty i zadania.
- `public/pages/dzialy/ogloszenia` - ogłoszenia.
- `public/pages/dzialy/shared` - wspólne widoki działowe.

Wspólne komponenty frontendu znajdują się w `public/components/shared`. Obejmują między innymi klienta socketów, logikę zamówień, integrację czatu zamówień, toasty, nagłówki działów i widget autoryzacji.

## 9. Komunikacja realtime

Komunikacja w czasie rzeczywistym jest realizowana głównie przez Socket.IO.

Wykorzystywane elementy:

- konfiguracja serwera Socket.IO w `src/config/socket-io.js`,
- broadcasty domenowe w `src/config/socket-broadcasts.js`,
- sockety modułowe, między innymi dla `orders`, `warehouse`, `tickets`, `projects`, `departments`, `braki` i `admin`.

Zapis danych oraz broadcast powinny być traktowane jako powiązane operacje. Zmiana statusu, przeniesienie zamówienia, dodanie braku, modyfikacja palety lub aktualizacja zadania powinny zostać rozesłane do odpowiednich klientów.

## 10. Migracje, seedery i mappery

Katalog `scripts` zawiera narzędzia do migracji danych, seedowania i prac utrzymaniowych.

Najważniejsze skrypty:

- `migrate-sqlite-to-postgres.js` - migracja SQLite do PostgreSQL.
- `map-order-store-to-relations.js` - mapowanie legacy zamówień do relacji.
- `map-braki-order-store-to-shortages.js` - mapowanie braków do `BrakiShortage`.
- `map-cutting-pallet-store-to-relations.js` - mapowanie palet cięcia do relacji.
- `archive-old-order-statuses.js` - porządkowanie starych statusów.
- seedery produktów, wymiarów, działów, kontrahentów i dostępów.

Przed uruchomieniem migracji lub mappera należy ustalić, czy operacja dotyczy danych źródłowych, danych relacyjnych czy obszaru hybrydowego.

## 11. Orientacyjna dokumentacja API

Lista obejmuje najważniejsze punkty wejścia. Nie jest pełną specyfikacją API.

### Autoryzacja i administracja

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/auth/users`
- `GET /api/admin/users`
- `GET /api/admin/access-options`

### Zamówienia

- `GET /orders`
- `POST /orders`
- `GET /orders_list`
- `POST /orders_list`
- `PATCH /api/patch-order`

### Braki

- `GET /api/braki-orders`
- `POST /api/braki-orders`
- `POST /api/braki/add-shortage`
- `POST /api/braki/complete-order`

### Magazyn

- `GET /api/warehouse-orders`
- `GET /api/warehouse-orders/:id`
- `GET /api/warehouse-orders/:id/pallets`
- `POST /api/warehouse-orders/:id/no-pallets/transport-pallets`
- `POST /api/warehouse-orders/:id/pallets/transport-weights`

Integracje magazynowe:

- `GET /api/monday/warehouse/orders/ready`
- `GET /api/monday/warehouse/orders/:id/details`
- `POST /api/monday/warehouse/orders/:id/claim`
- `POST /api/monday/warehouse/orders/:id/items/status`
- `POST /api/monday/warehouse/orders/:id/pallets/ready`
- `POST /api/monday/warehouse/orders/:id/finish`

W paletach pole `manualWeightKg` pełni rolę fallbacku wagi. Jeżeli zawiera poprawną liczbę, `summary.totalWeightKg` zwraca wagę ręczną. W przeciwnym razie waga jest liczona dynamicznie z wagi bazowej palety, produktów i `extraWeight`.

### Laser

- `GET /api/laser/types`
- `GET /api/laser/orders`
- `POST /api/laser/update-status`
- `GET /api/laser/history`

### Produkty, DXF i zdjęcia

- `GET /api/products`
- `POST /api/products/add`
- `GET /api/products/:sku`
- `POST /upload-dxf-progi`
- `GET /download-dxf-progi/:filename`
- `POST /upload-sku-thumbnail-progi`
- `POST /api/upload-product-photo/progi`

### Projekty, zgłoszenia i ogłoszenia

- `GET /api/projects/tasks`
- `GET /api/projects/categories`
- `GET /api/projects/tasks/:id/comments`
- `GET /api/tickets`
- `GET /api/tickets/:id/messages`
- `GET /api/announcements`
- `GET /api/announcements/unread-count`

### Druk i system

- `GET /admin/print-jobs/jobs`
- `POST /api/print/jobs/claim`
- `POST /api/print/jobs/:jobId/complete`
- `GET /health`
- `GET /client-ip`

## 12. Zasady pracy z kodem

Zalecenia dla dalszego rozwoju projektu:

- Nową logikę domenową należy dodawać do właściwego modułu, a nie bezpośrednio do `server.js`.
- Endpoint powinien być rejestrowany w `routes`, obsługa HTTP powinna znajdować się w `controller`, a logika biznesowa w `service`.
- Nowe statusy należy dodawać przez `WorkflowStatus`, jeżeli pasują do istniejącego mechanizmu.
- Przy zmianach w zamówieniach, brakach, magazynie, projektach i zgłoszeniach należy pamiętać o broadcastach.
- Legacy store należy usuwać tylko po potwierdzeniu, że nie korzystają z niego frontend, migracje ani ścieżki kompatybilności.
- Uploady powinny pozostawać w dedykowanych modułach.
- Dodanie modelu Prisma powinno być powiązane z migracją i weryfikacją relacji.
- Dodanie działu lub modułu wymaga sprawdzenia uprawnień, seederów i widoków.

## 13. Podsumowanie

Projekt jest modułową aplikacją produkcyjną, która łączy backend Express, komunikację realtime, frontend statyczny oraz relacyjną bazę danych Prisma/PostgreSQL. Jednocześnie zachowuje wybrane elementy legacy, aby umożliwić kontrolowaną migrację bez przerywania istniejących procesów.

Najważniejszą zasadą dalszego rozwoju jest utrzymywanie zmian w granicach właściwych modułów, zachowanie spójności z obecnym modelem uprawnień i workflow oraz rozsyłanie zmian do klientów w czasie rzeczywistym tam, gdzie wpływają one na pracę użytkowników.
