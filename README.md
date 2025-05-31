# B1-confer

## Abgabe:
## Blatt 4:
### Install and Build
Repo:
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git
```
Branch: Task4

Usage:
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git 
cd b1-confer
git checkout Task4
```
Afterwards, simply open the index.html in a web-browser. 

Git:
Use “git checkout <SHA1>” to switch between commits/tasks. 
E.g. git checkout 11b06fed7677302d8c7533170343fe171c0374f3

### Aufgabe 1: Event Sourcing - Timeline: 
Using the timeline is possible by clicking on a Event below the canvas. Logging (and showing them in UI) events when they happen, while not logging when, when the Users goes back in time.  
Edit: When logging add I initially stored a reference to the object (/the object itself). If that object would be edited and redrawn by the timeline, I would draw the reference! This may result in the object geting a color from the future. This can be fixed by logging a clone instead of the object reference.  
Edit 2: Storing a reference led to the problem of future actions not using to correct shape id, leading to an error. Therefore adding the id as a shape parameter for all shapes.  

### Aufgabe 2: Moving Shapes: 
Functionality delete selection. Right-clicking on the canvas while a shape / shapes is/are selected will open a context menu to remove them from the canvas ("Auswahl löschen").  
To cancel the process of removing the selecting the context menu can be closed by clicking outside the menu box. 

## LLM usage  
Using copilot for structure of the eventtype and explanations of specific behaviour. Otherwise first instance of all fixes.  