# B1-confer  
  
## Task 1:  
My Blatt 1 has not been graded yet, which was missed during the grading of Blatt 2. Prof. told me it would be corrected and since this is the last task please do.  
You can find my SPWA from Blatt one on this repo on the main branch (should be the default once cloned).  
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git
```  
See README.md there for more information.  
  
  
## Task 5:  
### Install and Build  
Repo:  
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git
```  
Branch: Task5  
  
Setup:  
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git 
cd b1-confer
git checkout Task5
docker compose up --build
```  
Usage:  
http://localhost:4200/  
http://localhost:8080/  
http://localhost/  
  
Git:
Use “git checkout <SHA1>” to switch between commits/tasks. 
E.g. git checkout 11b06fed7677302d8c7533170343fe171c0374f3  

Note:  
docker was only corrected implemented at the end of Task 5.5. Before that npm start was used. Recommend using the final git-hash for testing.   
  
### Architecture   
#### Client-side paths    
Since the client-side paths were specified in the task, the paths will not be explained in detail. Protected paths require a successful response from /api/check (jwt is set and validated).   
- / -> protected; If logged in, this site is the fallback path which serves master.html, otherwise redirect to /login. This home path serves a list of canvases the user is registered for, where Owners can delete their canvases and users can unregister from canvases.     
- /register -> This site displayes a form for email, password where clients can register a new account.  
- /login -> This site displayes a form for email, password where clients can login to an account.  
- /canvas/:id -> protected; If logged in and the canvas id exists in the database, displayes a canvas to draw on.  
- /profile -> protected; If logged in the users can see and edit their userId, email and display name.   
  
#### Serverside handling  
The following will provide a list of paths by the server (see [mod.rs](server/src/routes/mod.rs)) and a simplified explanation as to what their purpose is (this document will not explain functionality in depth but wants to provide the paths implemented as the solution). For more information on the specific handling by rust follow the referenced function in [mod.rs](mod.rs).   
- /: serve the homepage of application (the master.html for SPWA) which is "dest/static/html/master.html".  
- /channel: Path to initiate a websocket connection (is started by the client with ws://127.0.0.1:4200/channel).  
- /register:   
    - GET: serve the home file (master.html) to avoid getting 405.   
    - POST: handle form submission for new users and redirect to /login.   
- /login:  
    - GET: serve the home file (master.html) to avoid getting 405.   
    - POST: handle from submission to handle user logins and redirect to /.  
- /logout  
    - GET: serve the home file (master.html) to avoid getting 405.   
    - POST: handle logout (delete JWT and redirect to /login).    
- /profile:  
    - GET: serve the home file (master.html) to avoid getting 405.  
    - POST: handle form submission to update email and display name.  
- /api/check
    - GET: validate the users JWT for protected sites (responses are handled b by the client).   
- /api/jwt-log
    - GET: log the JWT on the servers console.  
- /api/jwt-refresh:  
    - GET: regenerates the JWT when needed (when the client joins a new canvas, canvas permissions change or email/displayname updates).  
- /api/profile:  
    - GET: serve profile information for a user to handle by the client.   
- /api/canvas:  
    - GET: get the clients canvasses from the JWT and display them on the home page (/).   
    - POST: handle create canvas button prompt from home page. Automatically created new canvas id with Owner permission for the logged in user.  
- /api/canvas/{canvas_id}:  
    - DELETE: handle delete button on homepage by owner.  
    - POST: handle unregister from canvas button on homepage (all users exept owner). Permissions are checked by server in addition to client.   
    - GET: check whether the canvas with the specified id exists (on /canvas/id client url).  
- /static: serve the files from dest/static.  
- fallback: all other paths provide the result from homepage (master.html).   

#### Websocket events:  
Functions for the websockete live in [ws.rs](/server/src/routes/ws.rs).  
Client side handles them in [app.ts](src/ts/app.ts).  
live-cycle:    
- Client -> Server: { type:"registerForCanvas", canvasId:"XXX"}  
- Server -> Client: { "type":"registered", "canvasId":"XXX", "clientId":"XXX", "clientPerm":"XXX", "moderated":true|false, "participants":[{"display_name":"XXX", "perm":"XXX", "user_id":"XXX"}, {...}, ...], "selfUserId":"XXX" }  
- Server -> Client: { type:"addShape", canvasId:"XXX", shape:{ type:"XXX", id:"XXX", strokeColor:"XXX", fillColor:"XXX", ?specificShapesPoints? } }, {}, ...
The server response contains additional information like the clients userId (to know if permission updates), moderated (so the new participant is instantly in the correct state). As addShape and deleteShape were implemented to broadcast drawevents already, the server reuses them to inform the new client of past events in the form of add and removal of shapes.  
To see the conversion of shape information to JSON information for the websocket see [wire.ts](/src/ts/drawer/wire.ts).  
  
Optional messages:  
- Client -> Server: { type:"unregisterForCanvas", canvasId:"XXX" }  unregisters the clientId from the canvases list (on serverside). Sends participantLeft Message to all other participants of a canvasId.  
- Server -> Client: { type:"participantJoined", canvasId:"XXX", participant: {...}}  informs other connected clientIds of a new participant that joined to display in client.  
- Server -> Client: { type:"participantLeft", canvasId:"XXX", participant: {...}}  similar to particiapntJoined. Is sent by client when the canvas page is left, the window or browser is closed.  
- Client -> Server: {type:"updatePermission", canvasId:"XXX", participant:{XXX}}  Owner, Co-Owner or Moderater updated a participants permission. Users permissions are checked on client- and server-side.   
- Server -> Client: { type:"permissionUpdated", canvasId:"XXX", participant:{...}}  updates the displayed permission for the participant in the participant list. The updated participants sends http GET /api/jwt-refresh.  
- Client -> Server: {type:"setModerated", canvasId:"XXX", moderated:true|false}  Owner, Co-Owner or Moderators can set moderated state with wich only V and above can draw.  
- Server -> Client: {type:"setModerated", "canvasId":"XXX", moderated:true|false}  Server broadcasts the updated moderated state to all clients.   
  
#### Note on database  
Tables:  
- users
    - user_id
    - email
    - password
    - display_name
- canvas_permissions
    - user_id
    - canvas_id
    - perm
- canvas_events
    - id
    - canvas_id
    - event_json
    - created_at

### Task 1: JSON-Webtokens - /home, /login, /register - f4e55533a1c87a98ad5d84201ef2bc2fdde53233  
This task is concentrating on all setting up the project structure with SPWA and a build process including typescript-compilation. This got a little complicated, because the tsconfig JSON file had to be seperated in a client- and server version, as both have different expectations. The problems arised from the server.ts and build.ts (see includes in tsconfig.server.json) using CommonJS. This is not compatible with the client-side scripts which are using ES modules (See static/html: ```<script type="module">```).  
It is possible to set up an inheritance with tsconfig files using "extends".  
  
The paths from the task have been setup. Now only the logic from the login/register is left (i.e. a database saving the user credentials).  
  
Correct routing has been setup with an api/check path, that is able to verify the JWT of a user (necessary for home path / canvas). The checkk is done by comparing the secret token the JWT was generated with with the one the server stored in .env (handled with npm: jsonwebtoken). Added a .env file to store environment variables (specifically: the JWT Secret used by the server).  
A register route/page was setup, with wich users can register into a sqlite3 database (npm: better-sqlite3), and storing hashed passwords. After a user registered he is redirected to /login.  
On logging into the app, the server generates a JWT using the users EMail. The JWT is send back to the user ("Set-Cookie") with "http-only" set, making it only visible to http-requests.  
  
Added script "npm run dev" watching for changes in the project and automatically restarting. In a productive environment ".env" should be listed in .gitignore, as it includes the JWT SECRET String. However, as it is necessary to run the app, while easily providing it to the examiner, it will be kept in git.  
  
The drawer.js is dynamically imported, when the home path is loaded with a valid JWT.  
The site is only reloaded, when the server needs to take action (e.g. post requests). This is during: login, register, logout. This is expected and within the limitations of SPWA.  
  
### Task 2: UserIDs und Display Names - 4c2bf7a79d6d75fb0d05e9baf14abeb3e6592a3f  
Currently the user db entry already as an id column as a primary key, which is therefore already unique an could be used. However, since this id is autoincremented it could give an idea on how many users are registered, giving insights into the database, therefore making the applikation less secure. Two new columns for this task for a randomized UserID and a display name.  
  
Created route /profile to display the new profile.html (spwa), get /api/profile (display the users current settings), post /profile (updating user data through server).  
  
### Task 3 & 4: User Rights on Canvases - 0fe2b83af2e2f45d9bcb449e7275df9e3bb52f26  
Since JWT functionality already exists, the rights of the canvases only have to be added. JWT generation is now done in a function by the server, using (next to mail, secret, duration) a list of canvases as well.  
When the user logs on, the server logs the payload of the JWT token (email, canvases, duration (issued at, expiration)). The payload is only logged on the server-side (not in the client console) therefore not displaying any sensitive information.  
However, this solution (logging the JWT payload on login) would not display the JWT payload on refresh. Loggin it during a request towards /api/check would generate many unneccessary logs, as it would also be logged by functionality of the profile & logout button. To avoid spamming the server, a dedicated endpoint will be created (/api/jwt-log) to control the timing to the jwt being logged to console. To control this to only be logged once, a boolean variable was implemented to keep track of the logging (This cannot be done on server side, as the server would observe other users sessiosn as well).  
  
At this time, the server does not check the letters coming from the database (R, W, ...). The permission letters therefore need to be handled carefully on definition to prevent users escalating their previleges. (In order for the rights to have a purpose, canvas IDs and a list of canvases for each users will be created [in task 5.5].)  
    
[updated dev script (package.json)]  
    
### Task 5: Multi User Application - e5f4fe011c78c7fac85a4f88973a9c37397fbab4  
The following are notes on implemented design choices and changes due to bugs. A description of server paths will be appended (architecture description).  

The tasks have not mentioned Rust or any requirements for the backend. However, moodle forum describes that if Rust is used 25 bonus points are possible. Therefore, the server.js will be rewritten into .rs. To acomplish this, a new server folder (cargo new server) will be created.  
  
Note on the canvasId: the canvas id is managed by the app.ts to hold the SPWA (to not reload). While the axum server ".route" has the implemented "/{var}" functionality (for reading the ID), it would reload the page.  

Websocket task is confusing, as it states "On all of the above [/home, /cavas/<id>, /login, /register] sites the client will create a websocket connection.". However the next sentence describes that user information (i.e. mail-address) should be used to initialize this ws-connection. As no user information is given when the user isn't logged in, the /login and /register sites will be ignored for websocket-connections. Regular GET and POST actions will be upheld. While client information such as the IP-address could be used, the tasks specifically mentions the users mail address.   
Websockets will only be used to manage the event handling, as it would not make sense to already create a bidirectional conversion when updating only profile or creating canvases. The websocket creation will therefore be triggered by URL /canvas/<id>.  
  
Only owner can delete canvas (http:delete /api/canvas/{id}). The delete button posed some problems, as it is being created dynamically (querying id that doesn't exist is not possible).   
Canvas deletion is broadcast to canvas participants ({type: "deleteCanvas", canvas_id: "{id}"}), which get redirected towards "/" (with alert).  
  
"participantJoined" and "participantLeft" are broadcast to the all canvas participants when a client connects with a websocket to the canvas. The JWT is updated through the event "needsJwtRefresh", which results in a http call towards (/api/jwt-refresh). Since the jwtGen func generates the jwt with the canvas db-table, this http call simply reexecutes the same old function. Changes of the display name will not be updating canvas (as that was not a requirement by the task, is only a quality of life change and will not crash the app).   

Added an unsubscribe Button for all canvas subscribers with permissions below Owner. Design choice: the owner cannot unsubscribe, they can only delete a canvas, they subscribed to. Terminology: registering for a canvas means entering a ws-connection for event handling to actively participate on the canvas page. Unregistering means leaving the canvas page. Subscription to a canvas page is done during registration (a db entry is done which is pulled on the home-page). Unsubscription means deleting this database entry and related permissions for this canvas.    

Added permission handling to the /canvas/id page with "updatePermission" as an event from the editor to the server. And a broadcast event "permissionUpdated" to participants. Additionally, in "permissionUpdated" the client with the same user_id as the updated participant will call /api/jwt-refresh.   

Implementing addShape and deleteShape is a design choice as sending the addShape event on every redraw would spam the websocket but users would be able to observe other users drawing live and not only get the broadcasted finished shape. The easiest way of implementation would be to handle the addShape and deleteShape ws client-messages in ui.ts:log(), as that is where the finished shapes are logged.  
HOWEVER: this would result in weird behaviour for the users. E.g. when participant1 (p1) is moving a shape, the finished location would only be displayed to p2 at the end of move. If p2 decides to move the same shape before p1 is finished, he could still AND edit/move/delete the shape. I am unsure what would happen in that case (which is bad).   
SOLUTION: While the task is not talking about this problem, this is legitimate concern, as all users could get problems during drawing.  
    
Implemented the moderated state as a toggle. If a user leaves and rejoins the moderated state would be automatically off, allowing "W" participants to desync from moderators. Therefore adding "moderated":bool to the "registered" ws-message.  

If "eventsForCanas" history on participantJoined should truly be persistent, it would need to be in the database. Because, if a participant is getting the list from other participants, the list would be empty if they are the first to rejoin a canvas (after a day for example). If this is not done, the canvas would only be live, not persistent (which would solve the task as well according to the tasks wording). Database (persistent) solution will be tried.   
For this purpose the database needs to be adjustd. Adding tables: "canvas_events" to store the message json data. As this is possible without adjusting the existing client side, it will be done as follows: addShape and deleteShape messages from clients for a canvas are saved into the canvas_events. On sending a "registering" message to a client, the server follows up by sending all saved addShape and deleteShape messages to the new participant (which the client can already handle). Since the task only describes would the solution "could" look like (using "eventsForCanvas" on join), this workaround is according to the tasks description. The implemented solution persists logout, unregistering and unsubscribing from a canvas.   
  
<<<<<<< HEAD

### Note on Ai and similar  
During the creation of the code ChatGPT was used to get initial ideas for the architecture of the project and possible meaning of tasks. Code parts were started through AI and debugged by me with autofill from Copilot and an explanation from AI.     
=======
Not implemented:  
- There is likely a bug for multiuser on moving shapes, as shapes are not getting locked for edits for other participatns during move events. If participant1 drags a shape to move it and participant2 edits the same shape during that timeframe it is unclear what will happen. In my mind: the edit of p2 send deleteShape and addShape to p1, leading to the edited shape being created at the origin of the move. However, as the drag event continuously creates new shapes for live vision, two shapes now exist, even though the participants didn't want to create a new shape. The shape_id is not the same as well, since the canvas.ts:addShape() creates is always creating new ids. Since this behaviour is not crashing the canvas (and participants) could delete the dublicated shape afterwards, the bug is not consdiered critical and will not be fixed.   
>>>>>>> e5f4fe011c78c7fac85a4f88973a9c37397fbab4
