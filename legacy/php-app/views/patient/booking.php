<?php
require_once "../app/models/Branch.php";
$branches = Branch::all();
?>

<h1 class="text-2xl font-bold mb-4">Book Appointment</h1>

<form action="actions/book.php" method="POST" class="space-y-4 max-w-md">

<select name="branch" id="branch" class="w-full border p-2 rounded" required>
<option value="">Select Branch</option>
<?php foreach($branches as $b): ?>
<option value="<?= $b['id'] ?>"><?= $b['name'] ?></option>
<?php endforeach; ?>
</select>

<select name="dentist" id="dentist" class="w-full border p-2 rounded" required>
<option value="">Select Dentist</option>
</select>

<input type="datetime-local" name="date" class="w-full border p-2 rounded" required>

<button class="bg-blue-600 text-white px-4 py-2 rounded">
Book Appointment
</button>

</form>

<script>
document.getElementById('branch').addEventListener('change', async function(){
    let res = await fetch("/opticsmile/public/actions/get_dentists.php?branch="+this.value);
    let data = await res.json();

    let dentist = document.getElementById('dentist');
    dentist.innerHTML = '<option value="">Select Dentist</option>';

    data.forEach(d=>{
        dentist.innerHTML += `<option value="${d.id}">${d.name}</option>`;
    });
});
</script>
