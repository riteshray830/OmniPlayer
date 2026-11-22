Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
strParent = fso.GetParentFolderName(WScript.ScriptFullName)
strApp = strParent & "\app.py"
WshShell.CurrentDirectory = strParent

pyExe = "C:\Users\rites\AppData\Local\Programs\Python\Python313\python.exe"
If Not fso.FileExists(pyExe) Then
    pyExe = "python"
End If

WshShell.Run """" & pyExe & """ """ & strApp & """", 0, False
