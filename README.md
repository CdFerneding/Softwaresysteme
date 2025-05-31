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

### Task 1: Event Sourcing - Timeline: efa5a5b0597af96e1e7ef3e71e6cc50fdb7ebb3b
Using the timeline is possible by clicking on a Event below the canvas. Logging (and showing them in UI) events when they happen, while not logging when, when the Users goes back in time.  
When logging add I initially stored a reference to the object (/the object itself). If that object would be edited and redrawn by the timeline, I would draw the reference! This may result in the object geting a color from the future. This can be fixed by logging a clone instead of the object reference. Storing a reference led to the problem of future actions not using to correct shape id, leading to an error. Therefore adding the id as a shape parameter for all shapes.  
Edit: When selecting a already selected shape, "select" should not be printed again in the timeline.  
Issue: fill and stroke color operate on the reference of a shape as well. 
> Explanation & Solution: When moving (or adding) a shape in Task 4.2 it could  get a color from the future, therefore adding stroke- and fillColor for the interface Shape (and move Event) as well.  
Issue: going back in time could mess up the use of the timeline in the future.  
> Explanation & Solution: When going back in time and making new changes would make these changes at the end of the timeline, which doesn't make sense. Either log a "goBack" event for when the timeline is used or keep track of the current state and insert the shapes in the correct position in the CanvasEvents array.  
> Solution: Ask Heidi on Monday if this is an issue worth fixing, as this does not break the functionality of the timeline (just making things weird). (My opintion: could be an interesting fix, but going back was just a tool for testing not usage, therefor this is not a "bug" the user is concered with.)  

### Task 2: Moving Shapes: 875c10229aac0dfc5d697e285e9b1630135b3c2b
Moving shape functionality is inside the Canvas constructor as event listeners.  
This task (/moving ONE shape) was basically a one-shot by GitHub copilot. Major adjustments needed in order to move mulitple shapes.  
Issue: Just selecting a shape will print the events remove and add (in the same location). While this is not technically an issue, this will spam events, when there shouldn't be.  
Solutions: Adding a move event. This works similar to the add shape, but was still complicated, as mulitple new parameteres were necessary (string of origin, dest, while handling multiple shapes).  
Hint for moving multiple shapes: remember that clicking on a shape to move it is also considered selection. Therefore, if wanting to move multiple shapes, ctrl will always need to be pressed. Though this is bad for the user experience it currently works. I will leave it like this.  
Edit: Adjusted the visual for the timeline.  

## LLM usage  
Using copilot for structure of the eventtype and explanations of specific behaviour. Otherwise first instance of all fixes.  