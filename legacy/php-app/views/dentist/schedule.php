<?php
require_once "../app/models/Appointment.php";
$list = Appointment::forDentist($_SESSION['user']['id']);
?>

<h2 class="text-xl font-bold mb-4">My Appointments</h2>

<?php foreach($list as $a): ?>
<div class="bg-white p-4 shadow mb-3 rounded">
    <b><?= $a['patient'] ?></b><br>
    <?= $a['appointment_date'] ?><br>
    Status: <?= $a['status'] ?>

    <form method="post" action="actions/update_status.php" class="mt-2">
        <input type="hidden" name="id" value="<?= $a['id'] ?>">
        <select name="status" class="border p-1">
            <option>confirmed</option>
            <option>completed</option>
            <option>cancelled</option>
        </select>
        <button class="bg-blue-600 text-white px-3 py-1 rounded">
            Update
        </button>
    </form>
</div>
<?php endforeach ?>
