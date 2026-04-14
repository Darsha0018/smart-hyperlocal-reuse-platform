# System Design: Smart Hyperlocal Reuse & Redistribution Platform

## 1. System Explanation

### Simple Explanation
Imagine a ride-booking or food delivery app, but instead of ordering a ride, you use it to give away items you no longer need. If you have an unused bicycle, you list it on the platform. The system instantly scans your neighborhood, finds users who need a bicycle, prioritizes them based on distance and urgency, and connects you with the best match. This creates a hyper-local, fast, and eco-friendly way to redistribute unused goods and reduce waste. 

### Technical Explanation
The platform is a multi-tier, distributed web application built entirely on standard Java Enterprise technologies. The core system operates using the MVC (Model-View-Controller) design pattern. Incoming HTTP requests are processed by Java Servlets (Controllers), which update the application state via JPA entities (Models), and render the result dynamically using JSP (Views). Real-time alerts push to users via a dedicated Java Socket layer. To handle complex, CPU-intensive geographic and priority sorting arrays, the matching algorithm is decoupled into a remote standalone service running via Java RMI (Remote Method Invocation). 

---

## 2. Full Architecture Diagram (Multi-Tier)

1. **Client / Presentation Layer:**
   - HTML, CSS, JavaScript (Vanilla UI rendered via JSP)
   - Responsible for rendering interfaces and client-side validation.
2. **Web / Application Layer:**
   - **Java Servlets:** Serve as controllers intercepting HTTP traffic, enforcing security, and mediating data.
   - **Java Server Pages (JSP):** Generate dynamic HTML content.
3. **Business Logic & Service Layer:**
   - Beans & Service Objects orchestrating validation and logic.
   - **Java Sockets Backend:** Dedicated daemon threads monitoring active sessions for real-time notifications.
4. **Distributed Computation Layer (RMI):**
   - **RMI Server Registry (`rmiregistry`):** Hosts the `MatchingEngine` interface.
   - RMI handles Haversine distance computations and weighted priority matching entirely separate from the web server footprint.
5. **Data Access / Persistence Layer:**
   - **JPA (Java Persistence API):** Abstract ORM interacting with the database.
6. **Database Layer:**
   - Relational DB (MySQL / PostgreSQL) storing entities.

---

## 3. Feature Modules

### User System
- **Registration & Authentication:** Secure sign-up/login.
- **Profile Management:** Location coordinates (latitude/longitude), default search radius, contact details.

### Item System
- **Inventory Management:** CRUD operations for items (e.g., Title, Category, Image, Description).
- **Status Lifecycle:** Tracks whether an item is *Available*, *Pending Pickup*, or *Claimed*.

### Matching System (Location + Priority)
- **Geo-Fencing:** Locates users within a localized radius.
- **Priority Scoring:** Evaluates requester urgency, platform reputation, and distance.

### Notification System (Java Sockets)
- Real-time bidirectional alerts between the server and active clients. When an item is awarded to a user, the Server Socket pushes a notification payload immediately without requiring a page refresh.

### Distributed Service (Java RMI)
- The matching logic requires iterating over potentially thousands of coordinates. This load is offloaded to a designated RMI remote JVM process. The web server passes User and Item coordinates to the RMI server, which executes the sorting and returns an ordered list of matched identifiers.

---

## 4. Database Design

| Table Name | Attributes | Relationships |
| :--- | :--- | :--- |
| **Users** | `id` (PK), `name`, `email`, `password_hash`, `lat`, `lng`, `reputation_score` | 1:N to Items, 1:N to Requests |
| **Items** | `id` (PK), `title`, `description`, `category`, `status`, `donor_id` (FK) | N:1 to Users (donor) |
| **Requests** | `id` (PK), `item_id` (FK), `requester_id` (FK), `status`, `urgency_level`, `created_at` | N:1 to Items, N:1 to Users |
| **Matches** | `id` (PK), `item_id` (FK), `receiver_id` (FK), `match_score`, `pickup_time` | Mapped from Requests |

---

## 5. API/Servlet Endpoint Design

- **`POST /auth/login`**: Authenticates user and sets HTTP session.
- **`POST /auth/register`**: Creates new user with geo-coordinates.
- **`GET /items`**: Retrieves all available items within the user's radius.
- **`POST /items/add`**: Donor uploads a new item to the platform.
- **`POST /requests/create`**: User requests a specific item.
- **`POST /matches/execute`**: Triggers the RMI system to calculate the winner for a specific item and updates the match entity.

---

## 6. Matching Logic Explanation

The matching algorithm is designed to prevent "first-come, first-serve" biases. When a cycle (e.g., 2 hours) finishes for a listed item, the matching algorithm triggers:
1. **Filtering:** Drop all requesters outside the donor's maximum radius.
2. **Distance Scoring:** Calculate Haversine distance between donor and each requester. Closer users get higher baseline points.
3. **Weighting:** Add modifiers based on:
   - *Urgency:* User declared urgency level (High, Med, Low).
   - *Fairness:* Users who have *not* received items recently gain a priority boost.
4. **Ranking:** The engine outputs a sorted queue. The item is awarded to index 0.

---

## 7. Socket Communication Flow

1. **Initialization:** When a user logs in, the browser client establishes a socket connection. (If strict Java Sockets are required, a small Java Applet or local daemon connects to the Java ServerSocket; if WebSocket is permitted by the flexible implementation logic, standard browser web sockets will apply).
2. **Listening:** The Java Server maintains an active connection map `<UserId, SocketChannel>`.
3. **Trigger:** The `/matches/execute` servlet finalizes a match.
4. **Dispatch:** The web tier invokes `SocketDispatcher.notifyUser(receiverId, "You've matched with an item!")`. The ServerSocket streams the string payload down to the specific client.

---

## 8. RMI System Design

- **Interface: `ItemMatchingRemote`** (extends `Remote`)
  - Method: `List<MatchResult> calculateBestMatches(ItemDTO item, List<RequesterDTO> requesters)` throws `RemoteException`
- **Implementation: `ItemMatchingServiceImpl`**
  - Contains the heavy CPU math (Haversine distances, ranking arrays).
- **RMI Registry:** Runs on port 1099.
- **Web Client (Servlet):** Looks up `rmi://localhost/MatchingService` and passes Data Transfer Objects (DTOs).

---

## 9. Folder/Project Structure

```text
smart-hyperlocal-reuse/
│
├── src/main/java/
│   ├── com/platform/
│   │   ├── controllers/     (Servlets)
│   │   ├── models/          (JPA Entities)
│   │   ├── dao/             (Data Access Objects via JPA)
│   │   ├── rmi/             (RMI Interfaces, Server & Implementation)
│   │   └── sockets/         (Socket server & handlers)
│
├── src/main/webapp/
│   ├── WEB-INF/
│   │   ├── web.xml          (Servlet configurations)
│   │   └── jsp/             (JSP views - protected)
│   ├── css/
│   ├── js/
│   ├── images/
│   └── index.jsp            (Landing page)
│
├── pom.xml                  (Dependencies)
```

---

## 10. Justification of Technology Choices

- **JSP/Servlets:** Provides a hardened, battle-tested standard for MVC applications. Keeping views mostly server-side (JSP) mitigates client-rendering overhead for older devices while offering seamless native integration.
- **JPA:** Replaces verbose raw JDBC, abstracting SQL code, protecting against injection, and speeding up development iterations of complex relationship mapping.
- **Java Sockets:** Native sockets offer an incredibly lightweight footprint with uncompromised latency, critical for instantaneous platform alerts comparable to an Uber ride assignment.
- **Java RMI:** Simulates Enterprise-grade SOA (Service Oriented Architecture) splitting. Separating heavy geographic calculations ensures that the main web server's threads don't get blocked during massive matching calculations.

---

> [!IMPORTANT]
> **Awaiting Review:** Phase 1 Design is complete. No code has been executed yet. Please review the architecture, flow, and design logic above. Reply with `"NEXT"` to proceed to Phase 2 (Implementation).
