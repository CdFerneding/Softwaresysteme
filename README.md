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
npm start # builds ts files, executes build.js and server.js
```  
Usage:  
http://localhost:4200/ 

Git:
Use “git checkout <SHA1>” to switch between commits/tasks. 
E.g. git checkout 11b06fed7677302d8c7533170343fe171c0374f3

### Task 1: JSON-Webtokens - /home, /login, /register -  
This task is concentrating on all setting up the project structure with SPWA and a build process including typescript-compilation. This got a little complicated, because the tsconfig JSON file had to be seperated in a client- and server version, as both have different expectations. The problems arised from the server.ts and build.ts (see includes in tsconfig.server.json) using CommonJS. This is not compatible with the client-side scripts which are using ES modules (See static/html: ```<script type="module">```).  
It is possible to set up an inheritance with tsconfig files using "extends".  
  
The paths from the task have been setup. Now only the logic from the login/register is left (i.e. a database saving the user credentials).  
  
Correct routing has been setup with an api/check path, that is able to verify the JWT of a user (necessary for home path / canvas). The checkk is done by comparing the secret token the JWT was generated with with the one the server stored in .env (handled with npm: jsonwebtoken). Added a .env file to store environment variables (specifically: the JWT Secret used by the server).  
A register route/page was setup, with wich users can register into a sqlite3 database (npm: better-sqlite3), and storing hashed passwords. After a user registered he is redirected to /login.  
On logging into the app, the server generates a JWT using the users EMail. The JWT is send back to the user ("Set-Cookie") with "http-only" set, making it only visible to http-requests.  
  
Added script "npm run dev" watching for changes in the project and automatically restarting. In a productive environment ".env" should be listed in .gitignore, as it includes the JWT SECRET String. However, as it is necessary to run the app, while easily providing it to the examiner, it will be kept in git.  
  
The drawer.js is dynamically imported, when the home path is loaded with a valid JWT.  
The site is only reloaded, when the server needs to take action (e.g. post requests). This is during: login, register, logout. This is expected and within the limitations of SPWA.  
  
### Task 2: UserIDs und Display Names -  
Currently the user db entry already as an id column as a primary key, which is therefore already unique an could be used. However, since this id is autoincremented it could give an idea on how many users are registered, giving insights into the database, therefore making the applikation less secure. Two new columns for this task for a randomized UserID and a display name.  
  
Created route /profile to display the new profile.html (spwa), get /api/profile (display the users current settings), post /profile (updating user data through server).  
  
### Task 3 & 4: User Rights on Canvases -  
Since JWT functionality already exists, the rights of the canvases only have to be added. JWT generation is now done in a function by the server, using (next to mail, secret, duration) a list of canvases as well.  
When the user logs on, the server logs the payload of the JWT token (email, canvases, duration (issued at, expiration)). The payload is only logged on the server-side (not in the client console) therefore not displaying any sensitive information.  
However, this solution (logging the JWT payload on login) would not display the JWT payload on refresh. Loggin it during a request towards /api/check would generate many unneccessary logs, as it would also be logged by functionality of the profile & logout button. To avoid spamming the server, a dedicated endpoint will be created (/api/jwt-log) to control the timing to the jwt being logged to console. To control this to only be logged once, a boolean variable was implemented to keep track of the logging (This cannot be done on server side, as the server would observe other users sessiosn as well).  
  
At this time, the server does not check the letters coming from the database (R, W, ...). The permission letters therefore need to be handled carefully on definition to prevent users escalating their previleges. (In order for the rights to have a purpose, canvas IDs and a list of canvases for each users will be created [in task 5.5].)  
    
[updated dev script (package.json)]  
    
### Task 5: Multi User Application -    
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
  
If "eventsForCanas" history on participantJoined should truly be persistent, it would need to be in the database. Because, if a participant is getting the list from other participants, the list would be empty if they are the first to rejoin a canvas (after a day for example). If this is not done, the canvas would only be live, not persistent (which would solve the task as well according to the tasks wording). 


  
Events:  
- registerForCanvas: the new ws-connection is getting a client_id, which is being sent to the client as well for the generation of shape_ids. Also, the participants of the canvas_id are sent to the client_id for information of permissions and management for the owner/moderators. Finally, the canvas_events are sent to the user, while he is being updated for new addShape and deleteShape events. When new users join a canvas, their JWT is updates, with that new connections also entering the database with ground level permissions (R).  
This event updates the users database entry. Through this update, the user will be able to see this canvas in his home-page and another call for jwt_gen (/api/jwt-refresh) will generate an up to data cookie (with all canvases this user has in the database).  
    
TODO:  
- Managing event "eventsForCanvas". If the canvas events are not saved in database, a client could request the events from another participant (which has them saved in the already generating "timelineContainer" [from Blatt 4]). Also: remove the buttons on the timelineContainer elements.   
- Generating shape_ids with client_id      
- [since broadcasting already works, communicating addShape and deleteShape should work fine]  

TODO (optional): 
- While not a specified requirement during this task, Blatt 1 had the hashes for static ressources.  
- Also fix browser functionality "back" and "forward" to the site does not reload (manage site history).  