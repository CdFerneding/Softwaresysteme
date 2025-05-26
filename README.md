Find this file on https://gitlab.informatik.hs-augsburg.de/confer/b1-confer on the Task 2 branch  
Hint: Task 1 is in the main branch. (For updating since permissions for Professor were previously incorrect.)

# SS-confer

## Installing & building
get the project with 
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git
cd b1-confer
git checkout Task2
```

build the project with
```
docker compose up --build
```
use the same to rebuild the repo

to stop the project
```
docker compose down
```

## Name
Softwaresysteme Task2

## Description
### Task 2.1:
![Klassische Webserver mit/ohne Sticky-Sessions/SPWA](ss-b2-1.jpg)

### Task 2.2: commit: fa0c3a2c28eea9a971145ea579ce0f23178395d1
Erstellen Sie eine HTML Seite auf der ein DIV mit einer grauen Hintergrundfarbe
als Zeichenfläche sichtbar ist. Die Zeichenfläche soll eine Höhe und Breite von
500px erhalten.
- Immer wenn Sie auf dieser Fläche Ihre Maus bewegen, zeigen Sie in einem Bereich unterhalb der Fläche die Koordinaten des Mauszeigers relativ zur linken oberen Ecke des Zeichendivs an.
- Wenn Sie auf die Fläche Klicken, fügen Sie einen Eintrag zu einer Punkteliste hinzu, die ebenfalls unterhalb der Zeichenfläche dargestellt wird

### Task 2.3: commit: 586441522d5fe7e27f7e1e65aecd58ad0d29726b
Erstellen Sie ein Framework zum Erstellen und Nutzen von Popup-Menüs. Sie müssen
folgende Features umsetzten:
- Sie können beliebig viele Instanzen des Menüs erstellen, indem Sie eine Funktion oder einen Konstruktor aufrufen. Die einzelnen Menü-Instanzen sollen unabhängig von einander funktionieren.
- Jede Instanz soll einfach durch einen Methodenaufruf (show im Beispiel) an einer Stelle innerhalb des Browsers angezeigt werden können.
- Wird ein Kontextmenü angezeigt, wird der Rest der Anwendung deaktiviert, d.h. Click-Events z.B. auf Links, die noch im Hintergrund sichtbar sind, sollen nur das Menü schließen, und nicht dem Link folgen.
- Jedes Menü soll durch eine API einfach um Menüeinträge und Trennlinien ergänzt werden können.
- Jeder Menüeintrag wird durch ein Objekt implementiert, dass eine Methode render besitzt. Diese Methode gibt ein DOM Objekt zurück, dass zur Darstellung des Eintrags genutzt wird.
- Für jeden Menüeintrag ist es möglich die Funktionalität, die durch das Klicken auf den Menüeintrag ausgeführt wird, frei zu definieren.

Unten finden Sie ein ausführliches Beispiel, wie so ein Menü zu nutzen ist.
Hinweis: Sie werden das Kontextmenü für das Projekt im 4. Blatt benötigen. Dort
wird erwartet, dass Sie die Funktionalität zur Verfügung haben. Sie dürfen das Kon-
textmenü auch mit TypeScript umsetzen, falls Sie dies wollen, oder mit ES6, z.B. um
Klassen zu verwenden.

Menünutzung - Beispiel - „Pseudo-Code” ähnlich zu JavaScript
```
import menuApi from /* read how to use modules ;) */ ;
function setupContextMenu ( menuApi ) {
const menu = menuApi . createMenu () ;
const mItem1 = menuApi . createItem ( " I 1 " , ( m ) = > {
console . log ( " I 1 " ) ; // Imagine we would do something great here
m . hide () ; // hide the menu , so m === menu
}) ;
const mItem2 = menuApi . createItem ( " I 2 " , () = > {
console . log ( " I 2 " ) ; // Imagine we would do something great here as
well
}) ;
const mT1 = menuApi . createSeparator () ;
const mItem3 = menuApi . createItem ( " I 3 " , ( m ) = > {
m . hide () ; // Here , we just want to hide the menu
}) ;
2
m1 . addItems ( mItem1 , mItem2 ) ;
m1 . addItem ( mT1 ) ;
m1 . addItems ( mItem3 ) ;
return menu ;
}
const menu = setupContextMenu ( menuApi ) ;
domElement . addListener ( ’ click ’ , ( e ) = > {
// do something to find the correct x , y values
menu . show (x , y ) ;
}) ;
domElement2 . addListener ( ’ click ’ , ( e ) = > {
// do something to find the correct x , y values
const dynamicItem = menuApi . createItem ( " II 5 " , ( m ) = > {
console . log ( " wow " ) ;
m . hide () ;
}) ;
// Order after the call : I 1 , I 2 , dynamicItem , Sep , I 3
menu . addItemAt ( dynamicItem , 2) ;
menu . show (x , y ) ;
menu . removeItem ( dynamicItem ) ;
}) ;
```

## Authors and acknowledgment
- Conrad Ferneding
- Skizzen und Erklärungen in 1.1 durch ChatGPT überprueft. 
- Initiale Logik (2.2) von ChatGPT
- menuApi Pseudocode von ChatGPT in menu.js übersetzt. Implementierung durch mich. 