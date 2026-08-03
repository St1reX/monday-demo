================================================================================
                    DOKUMENTACJA SYSTEMU ZARZĄDZANIA PRODUKCJĄ HURTOWĄ
================================================================================

SPIS TREŚCI:
1. Opis systemu
2. Wymagania i instalacja
3. Uruchomienie serwera
4. Struktura bazy danych
5. Komunikacja klient-serwer
6. Dokumentacja API
7. Moduły systemu
8. Konfiguracja środowiska

================================================================================
1. OPIS SYSTEMU
================================================================================

System zarządzania produkcją hurtową to kompleksowa platforma webowa do
zarządzania zamówieniami, produkcją i magazynem. Obsługuje dział:
- Progi 

Główne funkcje:
- Zarządzanie zamówieniami hurtowymi i Braki
- Śledzenie statusów produkcji
- System czatów (czat działowy, czat zamówień)
- Integracja z laserami (system laserowy)
- Powiadomienia w czasie rzeczywistym
- Panel administratora

================================================================================
2. WYMAGANIA I INSTALACJA
================================================================================

WYMAGANIA SYSTEMOWE:
- Node.js wersja 18.x lub wyższa
- npm (Node Package Manager)
- SQLite3 (wbudowany w system)
- System operacyjny: Windows/Linux/MacOS

INSTALACJA:

1. Pobierz pliki projektu:
   git clone <repozytorium>
   cd serwer

2. Zainstaluj zależności:
   npm install

3. Utwórz plik .env w głównym katalogu (opcjonalnie):

   # Konfiguracja serwera
   PORT=3000
   HOST=192.168.3.39
   
   # Sesja
   SESSION_SECRET=twoj-tajny-klucz-session

================================================================================
3. URUCHOMIENIE SERWERA
================================================================================

KOMENDA PODSTAWOWA:
   npm start

LUB BEZPOŚREDNIO:
   node server.js

DOMYŚLNE USTAWIENIA:
- Adres serwera: http://192.168.3.39:3000
- Port: 3000
- Baza danych: data/orders.db
- Pliki sesji: data/sessions.db

TRYB ROZWOJOWY (z auto-restart):
   npm run dev

================================================================================
4. STRUKTURA BAZY DANYCH
================================================================================

GŁÓWNE TABELE:

orders               - Główne zamówienia (z polami: id, tab, data)
orders_list          - Lista aktywnych zamówień hurtowych (progi)

history              - Historia zamówień
summary              - Podsumowania
dates                - Zakresy dat dla raportów
fileInfo             - Informacje o plikach

pallets              - Palety produkcyjne
cutting_pallets      - Palety do cięcia
palletCounter        - Licznik palet

braki_orders       - Zamówienia Braki (progi)

archive_orders       - Archiwum zamówień

product_stats      - Statystyki produktów (Braki i hurt)
app_users            - Użytkownicy systemu (username, password_hash, role, department)
app_user_settings    - Ustawienia użytkowników
announcements        - Ogłoszenia
announcement_comments - Komentarze do ogłoszeń
announcement_reads   - Śledzenie przeczytanych ogłoszeń
announcement_reactions - Reakcje na ogłoszenia

projects_categories  - Kategorie zadań/projektów
projects_tasks       - Zadania/projekty
projects_assignees   - Przydziały zadań
projects_comments    - Komentarze do zadań
projects_activity_log - Log aktywności
projects_task_reads  - Śledzenie przeczytanych zadań

tasks                - Zadania
missing_items        - Brakujące elementy
config               - Konfiguracja działów

laser_history        - Historia zamówień wyciętych na laserze

productPersonMap     - Mapowanie produktów do osób
rolls                - Rolki materiałów
accounting           - Księgowość

order_notifications  - Powiadomienia o zamówieniach
radio                - Dane radia (np. odtwarzacz)

================================================================================
5. KOMUNIKACJA KLIENT-SERWER
================================================================================

PROTOKOŁY:

1. HTTP/HTTPS
   - REST API dla operacji CRUD na danych
   - Przesyłanie plików (DXF, zdjęcia, screenshoty)
   - Sesje użytkowników

2. WEBSOCKET (Native)
   - Aktualizacje w czasie rzeczywistym
   - Synchronizacja zamówień między klientami
   - Powiadomienia o zmianach statusów
   - Ścieżka: WSS na tym samym porcie co HTTP

3. SOCKET.IO
   - Czat w czasie rzeczywistym
   - System powiadomień
   - Operacje na zadaniach/projektach
   - Ścieżka: /socket.io/

KOMUNIKACJA DANYCH:

Dane zamówień są przechowywane jako JSON w polu 'data' tabel.
Każda zakładka (tab) ma własny wpis w tabeli 'orders' z polami:
- id: INTEGER PRIMARY KEY
- tab: TEXT (identyfikator zakładki)
- data: TEXT (JSON z danymi zamówień)

WERSJONOWANIE OPTYMISTYCZNE:
System używa wersjonowania do zapobiegania konfliktom przy jednoczesnych
edycjach. Pole 'version' jest automatycznie inkrementowane przy każdej
aktualizacji.

================================================================================
6. DOKUMENTACJA API
================================================================================

ZAMÓWIENIA:
-----------

GET    /orders?tab=<tab>                  - Pobierz zamówienia dla zakładki
POST   /orders?tab=<tab>                  - Zapisz zamówienia dla zakładki
PATCH  /api/patch-order                    - Aktualizuj pojedyncze pole
                                           Parametry: tab, orderId, field, value

LISTY ZAMÓWIEŃ:
---------------

GET    /orders_list?department=<dept>     - Lista aktywnych zamówień działu
POST   /orders_list?department=<dept>     - Zapisz listę zamówień działu

HISTORIA:
---------

GET    /history?tab=<tab>                 - Pobierz historię
POST   /history?tab=<tab>                  - Zapisz historię
DELETE /history?tab=<tab>                 - Usuń historię

PODSUMOWANIA:
-------------

GET    /summary?tab=<tab>                  - Pobierz podsumowanie
POST   /summary?tab=<tab>                  - Zapisz podsumowanie
DELETE /summary?tab=<tab>                  - Usuń podsumowanie

DATY:
-----

GET    /dates?tab=<tab>                    - Pobierz zakres dat
POST   /dates?tab=<tab>                    - Zapisz zakres dat
DELETE /dates?tab=<tab>                    - Usuń zakres dat

PALETY:
-------

GET    /cutting_pallets?tab=<tab>          - Pobierz palety do cięcia
POST   /cutting_pallets?tab=<tab>          - Zapisz palety do cięcia

API LASEROWE:
-------------

GET    /api/laser/orders?type=<typ_lasera>  - Pobierz zamówienia dla lasera
POST   /api/laser/update-status             - Aktualizuj status zamówienia laserowego
                                           Parametry: id, table, tab, newStatus, laserType
GET    /api/laser/history?type=<typ>&days=<dni> - Historia wyciętych
POST   /api/laser/cleanup-history?days=<dni> - Wyczyść starą historię


BRAKI:
--------

GET    /api/braki-orders                  - Pobierz zamówienia Braki
POST   /api/braki-orders                  - Zapisz zamówienia Braki

STATUSY MAGAZYNOWE:
------------------

GET    /api/magazyn-statuses                - Pobierz statusy magazynowe
POST   /api/magazyn-statuses                - Dodaj status magazynowy
POST   /update-magazyn-status               - Aktualizuj status zamówienia
                                           Parametry: orderId, department, newStatus

CZAT ZAMÓWIEŃ:
--------------

GET    /api/chat/orders?department=<dept>&type=<type> - Pobierz zamówienia do tagowania
POST   /api/chat/upload                      - Prześlij zdjęcie na czat
GET    /api/magazyn/chat/unread-counts       - Pobierz liczby nieprzeczytanych

PLIKI DXF:
----------

GET    /list-dxf-progi/:skuNumber            - Lista plików DXF (progi)
GET    /list-all-dxf-progi                   - Lista wszystkich plików DXF
POST   /upload-dxf-progi                     - Wgraj plik DXF (progi)
GET    /download-dxf-progi/:filename         - Pobierz plik DXF (progi)
POST   /delete-dxf-progi                    - Usuń plik DXF (progi)

PLIKI ZDJĘĆ:
------------

POST   /upload-screenshot                    - Wgraj screenshot (progi)

POST   /upload-manufacturing-image-progi    - Wgraj zdjęcie produkcyjne (progi)
POST   /delete-manufacturing-image-progi    - Usuń zdjęcie produkcyjne (progi)

POST   /upload-sku-thumbnail-progi          - Wgraj miniaturę SKU (progi)

POST   /api/upload-product-photo/progi      - Zdjęcie produktu (progi)

KONFIGURACJA DZIAŁÓW:
---------------------

GET    /api/departments/:departmentSlug/statuses - Statusy działu

PRZYDZIAŁY SKU:
---------------

GET    /admin/sku-assignments?dept=<dept>   - Przydziały SKU działu
POST   /admin/update-sku-assignment         - Aktualizuj przydział SKU działu

ADMINISTRACJA:
-------------

GET    /admin/ip-nick-list                   - Lista użytkowników i IP
GET    /admin/connected-ips                 - Połączone adresy IP
GET    /admin/order-logs                     - Logi zamówień
POST   /admin/update-nickname                - Aktualizuj nick
DELETE /admin/nickname/:ip                  - Usuń zapisany nick
INNE ENDPOINTY:
--------------

GET    /client-ip                           - Pobierz IP klienta
GET    /api/my-identity                     - Tożsamość użytkownika
GET    /health                               - Status serwera
GET    /radio                                - Dane radia

================================================================================
7. MODUŁY SYSTEMU
================================================================================

MODUŁ CZATU (ChatManager):
- Obsługa czatu działowego
- Socket.io dla komunikacji real-time
- Śledzenie pozycji odczytu
- Obsługa obrazków

MODUŁ CZATU ZAMÓWIEŃ (OrderChatManager):
- Czat powiązany z konkretnymi zamówieniami
- System tagowania zamówień
- Statusy przeczytania dla wielu użytkowników

MODUŁ RADIOWY (RadioBackend):
- Odtwarzacz radia internetowego
- Zarządzanie stacjami
- Socket.io dla synchronizacji

MODUŁ ZADAŃ (Projects):
- Kategorie zadań
- Zadania i tickety
- Komentarze i załączniki
- Przydziały do użytkowników
- Log aktywności

MODUŁ OGŁOSZEŃ:
- Tworzenie ogłoszeń
- Komentarze
- Reakcje
- Śledzenie przeczytania

MODUŁ AUTENTYKACJI:
- Logowanie użytkowników
- Role (admin, user)
- Hasła hashowane bcrypt
- Sesje express

================================================================================
8. KONFIGURACJA ŚRODOWISKA
================================================================================

PLIK .ENV:

Tworzenie pliku .env w głównym katalogu projektu:

# Podstawowa konfiguracja
PORT=3000
HOST=192.168.3.39
SESSION_SECRET=super-secret-key-change-me-in-production


KATALOGI DANYCH:
- data/                 - Główna baza danych i pliki danych
- data/order-chat/      - Wiadomości czatu zamówień
- data/chat-uploads/    - Przesłane obrazy czatu
- public/dzialy/        - Pliki działów (HTML, JS, CSS)
- public/dzialy/progi/  - Pliki działu progi
- public/dzialy/admin/ - Panel administratora

DOMYŚLNY ADMINISTRATOR:
- Login: admin
- Hasło: admin123
(ZMIANA HASŁA JEST WYMAGANA W PRODUKCJI!)

================================================================================
                              KONIEC DOKUMENTACJI
================================================================================
