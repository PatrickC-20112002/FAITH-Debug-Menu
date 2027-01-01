// Add our persistent debug controller to the loading room in FAITH v1.7.
// Append the new resources so the existing asset indexes stay the same.
// The game bytecode uses those indexes, so they cannot move.
using System.Text.RegularExpressions;
using UndertaleModLib;
using UndertaleModLib.Compiler;
using UndertaleModLib.Models;

const string ObjectName = "obj_mod_debug", RoomName = "rm_UT_initLoad";

if (args.Length != 3)
{
    Console.Error.WriteLine("Usage: ModBuilder <input data.win> <folder of GML events> <output data.win>");
    return 2;
}

byte[] source = File.ReadAllBytes(args[0]);
UndertaleData data = Read(source);

// Check that the library can read and write the original without changing it.
if (!Write(data).AsSpan().SequenceEqual(source)) return Fail("Unmodified round trip is not byte-identical.");
if (data.GameObjects.ByName(ObjectName) != null) return Fail("The input already contains the debug menu.");
var before = new Counts(data);

// Use UndertaleModTool event names: Step_0 is Step, Step_1 is Begin Step
// and Draw_64 is Draw GUI. The importer attaches the GML using these names.
var files = Directory.GetFiles(args[1], "*.gml").Order(StringComparer.Ordinal).ToList();
if (files.Count == 0) return Fail("No GML files found.");
var debugObject = new UndertaleGameObject
{
    Name = data.Strings.MakeString(ObjectName),
    Persistent = true,
    Visible = true,
    Managed = true
};
data.GameObjects.Add(debugObject);
var import = new CodeImportGroup(data) { AutoCreateAssets = true };
foreach (string file in files)
    import.QueueReplace($"gml_Object_{ObjectName}_{Path.GetFileNameWithoutExtension(file)}", File.ReadAllText(file).ReplaceLineEndings("\n"));
import.Import();

// The importer leaves the action fields blank, so copy the defaults from
// an existing Create event in the loading room.
var room = data.Rooms.ByName(RoomName);
var native = room.GameObjects[0].ObjectDefinition.Events[(int)EventType.Create][0].Actions[0];
foreach (var action in debugObject.Events.SelectMany(list => list).SelectMany(e => e.Actions))
    (action.LibID, action.ID, action.Kind, action.ExeType, action.Who, action.ActionName)
        = (native.LibID, native.ID, native.Kind, native.ExeType, native.Who, native.ActionName);

var instance = new UndertaleRoom.GameObject { InstanceID = data.GeneralInfo.LastObj++, ObjectDefinition = debugObject, ImageSpeed = 1 };
var layer = room.Layers.Single(l => l.LayerType == UndertaleRoom.LayerType.Instances);
room.GameObjects.Add(instance);
layer.InstancesData.Instances.Add(instance);

byte[] built = Write(data);

// Read back the output to check the actual file rather than the in-memory data.
UndertaleData check = Read(built);
var code = check.Code.Skip(before.Code).ToList();
int events = check.GameObjects[^1].Events.Sum(list => list.Count);
if (code.Count != files.Count || events != files.Count) return Fail("A GML file was not attached to an event.");

// The menu does not need Steam, DLL, file or network calls.
// Reject those calls in our added code so the menu cannot use them.
var functions = code.SelectMany(c => c.Instructions).Where(i => i.ValueFunction != null)
    .Select(i => i.ValueFunction.Name.Content).Distinct().Order(StringComparer.Ordinal).ToList();
var extensionFunctions = check.Extensions.SelectMany(e => e.Files).SelectMany(f => f.Functions).Select(f => f.Name.Content).ToHashSet();
var refused = functions.Where(f => extensionFunctions.Contains(f) || ForbiddenFunctions().IsMatch(f)).ToList();
if (refused.Count > 0) return Fail("The menu uses functions that are not allowed: " + string.Join(", ", refused));

// A typo in a GML function name can compile as a variable call and only fail
// in-game. Our menu does not need variable calls, so reject them.
if (code.SelectMany(c => c.Instructions).Any(i => i.Kind == UndertaleInstruction.Opcode.CallV))
    return Fail("The menu calls a function that does not exist.");

// Remove our additions from the test copy and compare it with the original.
// This checks that the build did not change existing code or assets.
before.Restore(check, RoomName);
if (!Write(check).AsSpan().SequenceEqual(source)) return Fail("Removing the menu did not restore the input.");

File.WriteAllBytes(args[2], built);
Console.WriteLine($"Added {ObjectName} with {files.Count} events, reversal verified.");
Console.WriteLine("Functions used: " + string.Join(", ", functions));
return 0;

static int Fail(string reason)
{
    Console.Error.WriteLine(reason + " Nothing was written.");
    return 1;
}

static UndertaleData Read(byte[] bytes)
{
    using var stream = new MemoryStream(bytes, writable: false);
    return UndertaleIO.Read(stream, (warning, important) => throw new InvalidDataException(warning));
}

static byte[] Write(UndertaleData data)
{
    using var stream = new MemoryStream();
    UndertaleIO.Write(stream, data);
    return stream.ToArray();
}

partial class Program
{
    [GeneratedRegex("^(steam_|external_|file_|ini_|directory_|buffer_(async_)?(save|load)|game_(save|load)|screen_save|surface_save|sprite_save|ds_map_secure_|http_|network_|url_|execute_|script_execute|asset_get_index)")]
    private static partial Regex ForbiddenFunctions();
}

// Remember the original resource counts so we can reverse the build for testing.
class Counts(UndertaleData d)
{
    public readonly int Code = d.Code.Count;
    readonly int objects = d.GameObjects.Count, strings = d.Strings.Count, variables = d.Variables.Count,
        functions = d.Functions.Count, locals = d.CodeLocals.Count;
    readonly uint lastObj = d.GeneralInfo.LastObj, vars1 = d.VarCount1, vars2 = d.VarCount2, maxLocals = d.MaxLocalVarCount;

    public void Restore(UndertaleData d, string roomName)
    {
        var room = d.Rooms.ByName(roomName);
        room.GameObjects.RemoveAt(room.GameObjects.Count - 1);
        var layer = room.Layers.Single(l => l.LayerType == UndertaleRoom.LayerType.Instances);
        layer.InstancesData.Instances.RemoveAt(layer.InstancesData.Instances.Count - 1);
        Trim(d.GameObjects, objects);
        Trim(d.Code, Code);
        Trim(d.CodeLocals, locals);
        Trim(d.Functions, functions);
        Trim(d.Variables, variables);
        Trim(d.Strings, strings);
        (d.GeneralInfo.LastObj, d.VarCount1, d.VarCount2, d.MaxLocalVarCount) = (lastObj, vars1, vars2, maxLocals);
    }

    static void Trim<T>(IList<T> list, int count)
    {
        while (list.Count > count) list.RemoveAt(list.Count - 1);
    }
}
